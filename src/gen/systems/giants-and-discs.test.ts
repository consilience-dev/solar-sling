import { describe, expect, it } from 'vitest';
import type { ArchetypeId } from '@/contracts/galaxy';
import type { SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { hypot, tanh } from '@/core';
import { transitSim } from '@/sim/transit';
import { chainGain } from './chains';
import { ARCHETYPES, generateSystem } from './index';
import { parEntryW } from './kit';
import { parGain } from './kit-g4';
import { radialExtent } from './rails';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';
import { circles, hazard, many, still } from './testing-g4';

describe('all five', () => {
  const IDS = ['redGiant', 'blueGiant', 'whiteDwarf', 'protoDisk', 'triple'] as const;

  it.each(IDS)('%s is two chains of 9 to 14 bodies that together give 2.4 times par', (id) => {
    for (const { spec, tier, seed } of many(id, 40)) {
      const links = spec.bodies.filter((b) => b.anchor);
      expect(links.length, `seed ${seed}`).toBeGreaterThanOrEqual(9);
      expect(links.length, `seed ${seed}`).toBeLessThanOrEqual(14);
      const par = parGain(sampleParams(sampleNode(id, seed, tier)));
      expect(chainGain(links) / par, `seed ${seed}`).toBeGreaterThan(2.35);
    }
  });

  it.each(IDS)('%s has a ring within 100 su of the start of every lane', (id) => {
    for (const { spec, tier, seed } of many(id, 40)) {
      const speed = C_SU * tanh(parEntryW(sampleParams(sampleNode(id, seed, tier))));
      for (const { offset } of spec.entryLanes) {
        const y0 = -Math.sqrt(spec.radius ** 2 - offset ** 2);
        let first = 0;
        const reached = () =>
          spec.bodies.some((b) => {
            const at = transitSim.bodyState(spec, b.id, first / speed, { ...still });
            return b.anchor && hypot(at.x - offset, at.y - y0 - first) < b.anchor.ringRadius;
          });
        while (first <= 100 && !reached()) first++;
        expect(first, `seed ${seed}, lane at ${offset}`).toBeLessThanOrEqual(100);
      }
    }
  });

  // Not the triple: its planet sweeps across the port lane, timed to miss. systems.test.ts flies that.
  it.each(['redGiant', 'blueGiant', 'whiteDwarf', 'protoDisk'] as const)(
    '%s has a fallback that two outer lanes can cross without a scratch',
    (id) => {
      for (const seed of [0, 1, 2]) {
        const spec = ARCHETYPES[id].fallback(sampleParams(sampleNode(id, seed)));
        const lane = spec.entryLanes[2]!.offset;
        for (const b of spec.bodies) {
          const { hi } = radialExtent(spec.bodies, b.id);
          expect(hi + b.radius + SHIP_RADIUS_SU, b.name).toBeLessThan(lane);
        }
      }
    },
  );

  it.each(IDS)('%s has harvest arcs in every system, with the richest pickup last', (id) => {
    for (const { spec, seed } of many(id, 40)) {
      const arcs = spec.bodies.flatMap((b) =>
        (['fuel', 'scrap'] as const).flatMap((kind) => circles(spec, b, kind)),
      );
      const sweeps = arcs.filter((arc) => arc.length >= 5);
      expect(sweeps.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      for (const arc of sweeps) {
        expect(arc.at(-1)!.amount / arc[0]!.amount, `seed ${seed}`).toBeCloseTo(2, 6);
      }
    }
  });

  const at = (id: ArchetypeId, tier: number) =>
    Array.from({ length: 16 }, (_, seed) =>
      generateSystem(sampleNode(id, seed, tier), SAMPLE_CONTEXT),
    );
  const mean = (list: SystemSpec[], of: (s: SystemSpec) => number) =>
    list.reduce((sum, s) => sum + of(s), 0) / list.length;
  const rocks = (s: SystemSpec) => hazard(s, 'belt').reduce((n, h) => n + h.rocks.length, 0);
  const heat = (s: SystemSpec) => s.bodies.reduce((n, b) => Math.max(n, b.heat?.rate ?? 0), 0);
  const flares = (s: SystemSpec) => hazard(s, 'flare').length;

  it.each([
    ['redGiant', 'heat', heat],
    ['blueGiant', 'heat', heat],
    ['blueGiant', 'rocks', rocks],
    ['whiteDwarf', 'rocks', rocks],
    ['protoDisk', 'rocks', rocks],
    ['triple', 'flares', flares],
  ] as const)('%s gets harder with tier: more %s', (id, _, of) => {
    expect(mean(at(id, 1), of)).toBeGreaterThan(1.4 * mean(at(id, 0), of));
  });

  // Needs `certify` from item B1, which is not merged yet: at least 95% of 40 seeds per archetype
  // should be certified within 3 attempts.
  it.todo('is certified within 3 attempts for 95% of seeds');
});
