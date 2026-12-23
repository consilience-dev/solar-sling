import { describe, expect, it } from 'vitest';
import type { SystemSpec } from '@/contracts/system';
import { cos, hypot, PI, sin, sinh } from '@/core';
import { transitSim } from '@/sim/transit';
import { passThroughLane } from './checks';
import { coast, HOLD, hazardsOf, launch, samples } from './testing-g5';

const all = samples('supernovaRemnant', 60);

/** Rapidity change of a par ship that leaves `from` su from the core along `bearing`, or flies at it. */
function shellEffect(spec: SystemSpec, w: number, shell: number, inward: boolean): number {
  const only = {
    ...spec,
    bodies: [{ ...spec.bodies[0]!, collide: 'none' as const }],
    hazards: [hazardsOf(spec, 'shell')[shell]!],
    pickups: [],
  };
  const s = launch(only, 1, w);
  if (!inward) {
    // On the way out, with the shell a little ahead.
    const { t0, speed } = only.hazards[0]!;
    s.t = Math.max(0, t0) + 4;
    s.y = Math.max(5, speed * (s.t - t0) - 30);
    Object.assign(s, { px: 0, py: sinh(w) });
  }
  const from = s.w;
  return coast(s).w - from;
}

describe('supernovaRemnant', () => {
  it('has one shell well on its way and a second that starts 12 to 20 seconds in', () => {
    for (const { spec } of all) {
      const [first, second, ...more] = hazardsOf(spec, 'shell');
      expect(more).toEqual([]);
      const front = (-first!.t0 * first!.speed) / spec.radius;
      expect(front).toBeGreaterThanOrEqual(0.25);
      expect(front).toBeLessThanOrEqual(0.4);
      expect(second!.t0).toBeGreaterThanOrEqual(12);
      expect(second!.t0).toBeLessThanOrEqual(20);
      for (const shell of [first!, second!]) {
        expect(shell.speed).toBeGreaterThanOrEqual(14);
        expect(shell.speed).toBeLessThanOrEqual(22);
        expect(shell.thickness).toBe(18);
      }
    }
  });

  it('brakes a ship that meets the first shell head-on and pays a ship that rides the second out', () => {
    for (const { spec, w, seed } of all.slice(0, 20)) {
      const brake = shellEffect(spec, w, 0, true);
      const ride = shellEffect(spec, w, 1, false);
      expect(brake, `seed ${seed}`).toBeLessThan(-0.2 * spec.dwPar);
      expect(ride, `seed ${seed}`).toBeGreaterThan(0.2 * spec.dwPar);
    }
  });

  it('marks a line from the core to an onward gate with scrap', () => {
    for (const { spec } of all) {
      const line = spec.pickups.filter((k) => k.kind === 'scrap' && k.body === -1);
      expect(line.length).toBeGreaterThanOrEqual(2);
      const bearings = new Set(line.map((k) => PI / 2 - k.angle0));
      expect(bearings.size).toBe(1);
      const [bearing] = bearings;
      const nearest = Math.min(...spec.exitBearings.map((b) => Math.abs(b - bearing!)));
      expect(nearest).toBeLessThan(1e-9);
    }
  });

  it('is a debris field to swing through: 9 to 14 pegs, mostly knots and wrecks, and one or two planets', () => {
    let knots = 0;
    let pegs = 0;
    for (const { spec } of all) {
      const anchored = spec.bodies.filter((b) => b.anchor);
      expect(anchored.length).toBeGreaterThanOrEqual(9);
      expect(anchored.length).toBeLessThanOrEqual(14);
      const planets = anchored.filter((b) => b.kind === 'planet');
      expect(planets.length).toBeGreaterThanOrEqual(1);
      expect(planets.length).toBeLessThanOrEqual(2);
      knots += anchored.filter((b) => b.kind === 'asteroid').length;
      pegs += anchored.length;
    }
    expect(knots).toBeGreaterThan(pegs / 3);
  });

  it('gives every lane something to grab within three seconds, before the first shell arrives', () => {
    for (const { spec, w, seed } of all) {
      for (const lane of [0, 1, 2]) {
        const s = launch(spec, lane, w);
        while (!s.outcome && s.tethers === 0) transitSim.step(s, HOLD);
        expect(s.t, `seed ${seed}, lane ${lane}`).toBeLessThan(3);
        expect(s.hazardFlag.some((hit) => hit === 1)).toBe(false);
      }
    }
  });

  it('lets a ship without input through the default lane unharmed, shells included', () => {
    for (const { spec, p, w, seed } of all) {
      const s = coast(launch(spec, passThroughLane(spec, p), w));
      expect(s.outcome, `seed ${seed}`).toBe('exited');
      expect(s.damageTaken, `seed ${seed}`).toBe(0);
    }
  });

  it('keeps its fragments few, and between the core and the chains', () => {
    const belts = all.filter(({ spec }) => hazardsOf(spec, 'belt').length > 0);
    expect(belts.length).toBeGreaterThan(all.length / 2);
    for (const { spec } of belts) {
      const [belt] = hazardsOf(spec, 'belt');
      const rings = spec.bodies
        .filter((b) => b.orbit)
        .map((b) => b.orbit!.a - b.anchor!.ringRadius);
      expect(belt!.rocks.length).toBeLessThanOrEqual(15);
      for (const rock of belt!.rocks) {
        expect(rock.r - rock.radius).toBeGreaterThan(spec.bodies[0]!.anchor!.ringRadius);
        expect(rock.r + rock.radius).toBeLessThan(Math.min(...rings));
      }
    }
  });

  it('hides exotic matter between the fragments and healing on the tightest arcs near the core', () => {
    for (const { spec } of all) {
      const inner = spec.bodies.filter((b) => b.orbit).sort((a, b) => a.orbit!.a - b.orbit!.a);
      // The core counts too: a brave ship finds the pod on its arcs.
      const deepest = [0, ...inner.slice(0, 6).map((b) => b.id)];
      const snacks = spec.pickups.filter((k) => k.kind === 'snacks');
      expect(snacks.length).toBeGreaterThan(0);
      for (const k of snacks) {
        expect(k.r).toBeLessThan(0.5 * spec.bodies[k.body]!.anchor!.ringRadius);
      }
      expect(snacks.some((k) => deepest.includes(k.body))).toBe(true);
      const [belt] = hazardsOf(spec, 'belt');
      if (!belt) continue;
      const exotic = spec.pickups.filter((k) => k.kind === 'exotic');
      expect(exotic.some((k) => k.body === 0 && k.r === belt.rRef)).toBe(true);
      for (const k of exotic.filter((x) => x.body === 0)) {
        // Between two rocks, never on one, and it stays there because they circle together.
        for (const rock of belt.rocks) {
          const dx = k.r * cos(k.angle0) - rock.r * cos(rock.angle0);
          const dy = k.r * sin(k.angle0) - rock.r * sin(rock.angle0);
          expect(hypot(dx, dy)).toBeGreaterThan(rock.radius + 4);
        }
      }
    }
  });

  it('holds a weak pulsar in about three of five', () => {
    const pulsars = all.filter(({ spec }) => hazardsOf(spec, 'beam').length > 0);
    expect(pulsars.length / all.length).toBeGreaterThan(0.4);
    expect(pulsars.length / all.length).toBeLessThan(0.8);
  });
});
