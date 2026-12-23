import { describe, expect, it } from 'vitest';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { hypot, tanh } from '@/core';
import { transitSim } from '@/sim/transit';
import { closestApproach } from './checks';
import { parEntryW } from './kit';
import { sampleNode, sampleParams } from './testing';
import { hazard, many, planets, still } from './testing-g4';

describe('triple', () => {
  const list = many('triple');
  const buoyOf = (s: SystemSpec) => s.bodies.find((b) => b.kind === 'station')!;
  const reach = (s: SystemSpec, hub: BodySpec) =>
    Math.max(
      hub.anchor?.ringRadius ?? 0,
      ...s.bodies.filter((b) => b.parent === hub.id).map((b) => b.orbit!.a + b.anchor!.ringRadius),
    );

  it('has a snack pod at the balance point between the two close stars', () => {
    for (const { spec } of list) {
      const pod = spec.pickups.filter((k) => k.kind === 'snacks' && k.body === buoyOf(spec).id);
      expect(pod).toHaveLength(1);
      expect(pod[0]!.r).toBe(0);
    }
  });

  it('has two arenas that never overlap, each with planets', () => {
    for (const { spec, seed } of list) {
      const third = spec.bodies[0]!;
      const buoy = buoyOf(spec);
      const near = closestApproach(spec, third.id, buoy.id);
      expect(near, `seed ${seed}`).toBeGreaterThan(reach(spec, third) + reach(spec, buoy));
      for (const hub of [third, buoy]) {
        const own = planets(spec).filter((b) => b.parent === hub.id);
        expect(own.length).toBeGreaterThanOrEqual(1);
        expect(own.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it('is a close pair and a distant third star, in stable proportions', () => {
    for (const { spec } of list) {
      const third = spec.bodies[0]!;
      const [a, b] = spec.bodies.filter((x) => x.kind === 'star' && x !== third);
      const inner = a!.orbit!.a + b!.orbit!.a;
      expect(inner).toBeGreaterThanOrEqual(70);
      expect(inner).toBeLessThanOrEqual(110);
      expect(third.orbit!.a).toBeGreaterThanOrEqual(380);
      expect(third.orbit!.a).toBeLessThanOrEqual(480);
      expect(closestApproach(spec, third.id, buoyOf(spec).id)).toBeGreaterThanOrEqual(3.5 * inner);
      expect(a!.orbit!.period).toBe(b!.orbit!.period);
    }
  });

  // checks.ts treats everything that travels together as one orbit, so rings inside an arena are tested here.
  it('keeps the anchor rings inside each arena apart', () => {
    for (const { spec, seed } of list) {
      const ringed = spec.bodies.filter((b) => b.anchor);
      for (const a of ringed) {
        for (const b of ringed) {
          if (b.id <= a.id) continue;
          const gap = closestApproach(spec, a.id, b.id);
          const need = a.anchor!.ringRadius + b.anchor!.ringRadius;
          expect(gap, `seed ${seed}: ${a.name}, ${b.name}`).toBeGreaterThanOrEqual(need);
        }
      }
    }
  });

  it('puts an entry lane through each arena when a ship at par gets there', () => {
    let good = 0;
    for (const { spec, tier } of list) {
      const speed = C_SU * tanh(parEntryW(sampleParams(sampleNode('triple', 0, tier))));
      const meets = (hub: BodySpec) =>
        spec.entryLanes.some(({ offset }) => {
          const y0 = -Math.sqrt(spec.radius ** 2 - offset ** 2);
          for (let t = 0; t < (2 * -y0) / speed; t += 0.25) {
            const at = transitSim.bodyState(spec, hub.id, t, { ...still });
            if (hypot(at.x - offset, at.y - y0 - speed * t) < reach(spec, hub)) return true;
          }
          return false;
        });
      if (meets(spec.bodies[0]!) && meets(buoyOf(spec))) good++;
    }
    expect(good / list.length).toBeGreaterThan(0.95);
  });

  it('flares only at higher tiers, and only inside the third arena', () => {
    for (const { spec, tier } of list) {
      const flares = hazard(spec, 'flare');
      if (tier < 0.4) expect(flares).toEqual([]);
      for (const e of flares.flatMap((f) => f.events)) {
        expect(e.warn).toBeGreaterThanOrEqual(1.5);
        expect(e.range).toBeLessThanOrEqual(reach(spec, spec.bodies[0]!) + 1e-9);
      }
    }
  });
});
