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

const isGood = (s: TransitState, enough: number) =>
  s.outcome === 'exited' &&
  s.damageTaken === 0 &&
  s.w >= enough &&
  Math.abs(s.exitBearing) <= DEFAULT_BALANCE.run.maxExitBearing;
const beamSpeed = (spec: SystemSpec) => Math.abs(hazardsOf(spec, 'beam')[0]!.angVel);

describe('pulsar', () => {
  it('has one pair of beams that never reaches the outer lanes', () => {
    for (const { spec } of all) {
      const [beam, ...more] = hazardsOf(spec, 'beam');
      expect(more).toEqual([]);
      expect(beam!.count).toBe(2);
      expect(beam!.length).toBeGreaterThanOrEqual(260);
      expect(beam!.length + 2).toBeLessThan(spec.entryLanes[2]!.offset);
      // Slow enough for a par ship to cross the whole field behind a beam, fast enough to matter.
      expect(Math.abs(beam!.angVel)).toBeGreaterThanOrEqual(0.18);
      expect(Math.abs(beam!.angVel)).toBeLessThanOrEqual(0.4);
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
    'leaves a gap between the beams: an unharmed line with a good gain from the default lane',
    () => {
      const flown = all.slice(0, 24);
      const open = flown.filter(({ spec, p, w }) => {
        const enough = w + beginnerGain(p);
        const s = launch(spec, 0, w);
        while (!s.outcome && s.tethers === 0) transitSim.step(s, HOLD);
        while (!s.outcome && s.tSweep < PI) {
          // Let go here, then either fly out or swing the pulsar and try every moment to let go again.
          const next = transitSim.clone(s);
          if (isGood(coast(transitSim.clone(s)), enough)) return true;
          do {
            transitSim.step(next, { ...HOLD, anchor: hypot(next.x, next.y) < 80 });
          } while (!next.outcome && next.tBody !== 0);
          for (let i = 0; i < 240 && !next.outcome; i++) {
            if (i % 10 === 0 && isGood(coast(transitSim.clone(next)), enough)) return true;
            transitSim.step(next, HOLD);
          }
          for (let i = 0; i < 4; i++) transitSim.step(s, HOLD);
        }
        return false;
      });
      expect(open.length).toBeGreaterThanOrEqual(0.9 * flown.length);
    },
    TIMEOUT_MS,
  );

  it('hurts: a ship that drifts through the middle gets hit in most systems', () => {
    const hit = all.filter(({ spec, w }) => coast(launch(spec, 1, w)).damageTaken > 0);
    expect(hit.length).toBeGreaterThan(all.length / 2);
  });
});
