import { describe, expect, it } from 'vitest';
import type { SystemSpec } from '@/contracts/system';
import { atan2, cos, PI, sin, sinh } from '@/core';
import { coast, hazardsOf, launch, samples } from './testing-g5';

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

  it('is full of fast fragments: two to four knots on stretched orbits, planets and a sparse belt', () => {
    for (const { spec } of all) {
      const knots = spec.bodies.filter((b) => b.kind === 'asteroid');
      const planets = spec.bodies.filter((b) => b.kind === 'planet');
      expect(knots.length).toBeGreaterThanOrEqual(2);
      expect(knots.length).toBeLessThanOrEqual(4);
      expect(planets.length).toBeGreaterThanOrEqual(1);
      expect(planets.length).toBeLessThanOrEqual(2);
      for (const k of knots) {
        expect(k.orbit!.e).toBeGreaterThan(0.1);
        expect(k.anchor).not.toBeNull();
      }
      const [belt] = hazardsOf(spec, 'belt');
      expect(belt!.rocks.length).toBeLessThanOrEqual(15);
      for (const k of spec.pickups.filter((x) => x.kind === 'exotic')) {
        // Between two rocks, never on one, and it stays there because they circle together.
        for (const rock of belt!.rocks) {
          const dx = k.r * cos(k.angle0) - rock.r * cos(rock.angle0);
          const dy = k.r * sin(k.angle0) - rock.r * sin(rock.angle0);
          expect(Math.hypot(dx, dy)).toBeGreaterThan(rock.radius + 4);
        }
      }
    }
    expect(atan2(0, 1)).toBe(0);
  });

  it('holds a weak pulsar in about three of five', () => {
    const pulsars = all.filter(({ spec }) => hazardsOf(spec, 'beam').length > 0);
    expect(pulsars.length / all.length).toBeGreaterThan(0.4);
    expect(pulsars.length / all.length).toBeLessThan(0.8);
  });
});
