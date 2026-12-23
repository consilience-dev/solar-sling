import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { SystemSpec } from '@/contracts/system';
import type { TransitState } from '@/contracts/transit';
import { hypot, PI } from '@/core';
import { transitSim } from '@/sim/transit';
import { generateSystem } from './index';
import { TABLES } from './kit';
import { beginnerGain } from './kit-g5';
import { SAMPLE_CONTEXT, sampleNode } from './testing';
import { coast, HOLD, hazardsOf, launch, samples } from './testing-g5';

/** Drawing a pulsar takes a few dozen flights, so the longer tests get more time. */
const TIMEOUT_MS = 30_000;
const all = samples('pulsar', 60);

/**
 * Best gain of an unharmed exit after a chain of swings from the port lane. A beam search, which ends
 * as soon as it finds more than `enough`.
 */
function bestChain(spec: SystemSpec, w: number, enough: number): number {
  const [swings, width, releases, every] = [6, 12, 18, 12];
  const quiet = { ...spec, pickups: [] };
  /** Holds the button until another ring catches the ship. False when it flies out or gets hurt. */
  const grabs = (s: TransitState): boolean => {
    const { tethers } = s;
    while (!s.outcome && !s.damageTaken && s.tethers === tethers) transitSim.step(s, HOLD);
    return !s.outcome && !s.damageTaken;
  };
  let best = 0;
  const first = launch(quiet, 0, w);
  let ships = grabs(first) ? [first] : [];
  for (let k = 0; k < swings; k++) {
    const freed: TransitState[] = [];
    for (const s of ships) {
      for (let i = 0; i < releases && !s.outcome && !s.damageTaken; i++) {
        for (let n = 0; n < every; n++) transitSim.step(s, HOLD);
        const free = transitSim.clone(s);
        // Out of the ring first, or the next press would catch the same body again.
        do transitSim.step(free, { ...HOLD, anchor: false });
        while (free.sweepBody >= 0 && !free.outcome);
        if (free.damageTaken === 0 && !free.outcome) freed.push(free);
      }
    }
    for (const s of freed) {
      const out = coast(transitSim.clone(s));
      if (out.outcome !== 'exited' || out.damageTaken > 0) continue;
      const turned = Math.abs(out.exitBearing) > DEFAULT_BALANCE.run.maxExitBearing;
      if (!turned) best = Math.max(best, out.w - w);
      if (best > enough) return best;
    }
    ships = freed
      .filter(grabs)
      .sort((a, b) => b.w - a.w)
      .slice(0, width);
  }
  return best;
}
const beamSpeed = (spec: SystemSpec) => Math.abs(hazardsOf(spec, 'beam')[0]!.angVel);

describe('pulsar', () => {
  it('has one pair of beams that never reaches the outer lanes', () => {
    for (const { spec } of all) {
      const [beam, ...more] = hazardsOf(spec, 'beam');
      expect(more).toEqual([]);
      expect(beam!.count).toBe(2);
      expect(beam!.length).toBeGreaterThanOrEqual(170);
      expect(beam!.length + 2).toBeLessThan(spec.entryLanes[2]!.offset);
      // Slow enough for a par ship to cross the whole field behind a beam, fast enough to matter.
      expect(Math.abs(beam!.angVel)).toBeGreaterThanOrEqual(0.18);
      expect(Math.abs(beam!.angVel)).toBeLessThanOrEqual(0.4);
    }
  });

  it('is a chain of 9 to 14 bodies: a safe way round the beams and a way through them', () => {
    for (const { spec, seed } of all) {
      const pegs = spec.bodies.filter((b) => b.anchor);
      expect(pegs.length, `seed ${seed}`).toBeGreaterThanOrEqual(9);
      expect(pegs.length, `seed ${seed}`).toBeLessThanOrEqual(14);
      const { length } = hazardsOf(spec, 'beam')[0]!;
      const orbiters = pegs.filter((b) => b.orbit);
      const outside = orbiters.filter((b) => b.orbit!.a - b.anchor!.ringRadius > length);
      const inside = orbiters.filter((b) => b.orbit!.a - b.anchor!.ringRadius < length);
      // Three gates and at least four more swings that no beam ever reaches.
      expect(outside.length, `seed ${seed}`).toBeGreaterThanOrEqual(7);
      expect(inside.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('offers a first grab soon after the start of every lane', () => {
    for (const { spec, w, seed } of all.slice(0, 24)) {
      for (const lane of [0, 1, 2]) {
        const s = launch(spec, lane, w);
        const from = { x: s.x, y: s.y };
        while (!s.outcome && s.tethers === 0) transitSim.step(s, HOLD);
        expect(s.outcome, `seed ${seed}`).toBeNull();
        expect(hypot(s.x - from.x, s.y - from.y), `seed ${seed}`).toBeLessThan(110);
      }
    }
  });

  it('turns beams, spin and planets the same way, and faster at high tiers', () => {
    for (const { spec } of all) {
      const sense = spec.bodies[0]!.spin!.sense;
      expect(Math.sign(hazardsOf(spec, 'beam')[0]!.angVel)).toBe(sense);
      for (const b of spec.bodies) if (b.orbit) expect(b.orbit.dir).toBe(sense);
    }
    // `samples` walks through four tiers, from low to high.
    const mean = (k: number) => {
      const speeds = all.filter((_, i) => i % 4 === k).map(({ spec }) => beamSpeed(spec));
      return speeds.reduce((sum, v) => sum + v, 0) / speeds.length;
    };
    expect(mean(3)).toBeGreaterThan(mean(0));
  });

  it('pays half a par gain for half a turn at the anchor minimum with the spin, and takes it against', () => {
    for (const { spec, w } of all.slice(0, 12)) {
      const star = spec.bodies[0]!;
      const quiet = { ...spec, hazards: [], bodies: [star] };
      const gain = (side: 1 | -1) => {
        const s = launch(quiet, 1, w);
        // Drop the ship beside the star, moving so that it circles in the wanted sense.
        s.x = side * (star.anchor!.minRadius + 0.01);
        s.y = 0;
        const from = s.w;
        while (s.tSweep < PI) transitSim.step(s, HOLD);
        return s.w - from;
      };
      const sense = star.spin!.sense;
      expect(gain(sense)).toBeGreaterThan(0.4 * spec.dwPar);
      expect(gain(sense)).toBeLessThan(0.6 * spec.dwPar);
      expect(gain(sense === 1 ? -1 : 1)).toBeLessThan(-0.4 * spec.dwPar);
    }
  });

  it('keeps exotic matter outside the spin zone, where the beams pass', () => {
    for (const { spec } of all) {
      const [beam] = hazardsOf(spec, 'beam');
      for (const k of spec.pickups.filter((x) => x.kind === 'exotic')) {
        expect(k.body).toBe(0);
        expect(k.r).toBeGreaterThan(TABLES.compact.neutronSpinZone);
        expect(k.r).toBeLessThan(beam!.length);
      }
    }
  });

  it(
    'makes about two in five a magnetar near the galactic centre, and none elsewhere',
    () => {
      let magnetars = 0;
      for (let seed = 0; seed < 100; seed++) {
        const node = { ...sampleNode('pulsar', seed, 0.8), region: 'cmz' as const };
        const [star] = generateSystem(node, SAMPLE_CONTEXT).bodies;
        if (star!.visual.type === 'neutronStar' && star!.visual.magnetar) {
          magnetars++;
          expect(star!.heat!.radius).toBeGreaterThan(TABLES.heat.neutronStar.radius);
        }
      }
      expect(magnetars).toBeGreaterThan(25);
      expect(magnetars).toBeLessThan(55);
      for (const { spec } of all) expect(spec.bodies[0]!.visual).toMatchObject({ magnetar: false });
    },
    TIMEOUT_MS,
  );

  it(
    'leaves a way through: an unharmed chain of swings with a good gain from the default lane',
    () => {
      for (const { spec, p, w, seed } of all.slice(0, 6)) {
        const enough = beginnerGain(p);
        expect(bestChain(spec, w, enough), `seed ${seed}`).toBeGreaterThan(enough);
      }
    },
    TIMEOUT_MS,
  );

  it('hurts: the same way on the other side of the star, against the beams, is hit in most systems', () => {
    const hit = all.filter(({ spec, w }) => {
      const entryLanes = spec.entryLanes.map((lane, i) =>
        i === 1 ? { ...lane, offset: -lane.offset } : lane,
      );
      return coast(launch({ ...spec, entryLanes }, 1, w)).damageTaken > 0;
    });
    expect(hit.length).toBeGreaterThan(all.length / 2);
  });
});
