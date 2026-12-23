import { describe, expect, it } from 'vitest';
import { PI } from '@/core';
import { transitSim } from '@/sim/transit';
import { generateSystem } from './index';
import { TABLES } from './kit';
import { SAMPLE_CONTEXT, sampleNode } from './testing';
import { coast, HOLD, hazardsOf, launch, samples } from './testing-g5';

const all = samples('pulsar', 60);

describe('pulsar', () => {
  it('has one pair of beams that never reaches the outer lanes', () => {
    for (const { spec } of all) {
      const [beam, ...more] = hazardsOf(spec, 'beam');
      expect(more).toEqual([]);
      expect(beam!.count).toBe(2);
      expect(beam!.length).toBeGreaterThanOrEqual(260);
      expect(beam!.length + 2).toBeLessThan(spec.entryLanes[2]!.offset);
      expect(Math.abs(beam!.angVel)).toBeGreaterThanOrEqual(0.5);
      expect(Math.abs(beam!.angVel)).toBeLessThanOrEqual(1.1);
    }
  });

  it('turns beams, spin and planets the same way, and faster at high tiers', () => {
    for (const { spec } of all) {
      const sense = spec.bodies[0]!.spin!.sense;
      expect(Math.sign(hazardsOf(spec, 'beam')[0]!.angVel)).toBe(sense);
      for (const b of spec.bodies) if (b.orbit) expect(b.orbit.dir).toBe(sense);
    }
    const speed = (tier: number) =>
      Math.abs(
        hazardsOf(generateSystem(sampleNode('pulsar', 3, tier), SAMPLE_CONTEXT), 'beam')[0]!.angVel,
      );
    expect(speed(1)).toBeGreaterThan(speed(0));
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

  it('makes about two in five a magnetar near the galactic centre, and none elsewhere', () => {
    let magnetars = 0;
    for (let seed = 0; seed < 200; seed++) {
      const node = { ...sampleNode('pulsar', seed, 0.8), region: 'cmz' as const };
      const [star] = generateSystem(node, SAMPLE_CONTEXT).bodies;
      if (star!.visual.type === 'neutronStar' && star!.visual.magnetar) {
        magnetars++;
        expect(star!.heat!.radius).toBeGreaterThan(TABLES.heat.neutronStar.radius);
      }
    }
    expect(magnetars).toBeGreaterThan(56);
    expect(magnetars).toBeLessThan(104);
    for (const { spec } of all) expect(spec.bodies[0]!.visual).toMatchObject({ magnetar: false });
  });

  it('hurts: a ship that drifts through the middle gets hit in most systems', () => {
    const hit = all.filter(({ spec, w }) => coast(launch(spec, 1, w)).damageTaken > 0);
    expect(hit.length).toBeGreaterThan(all.length / 2);
  });
});
