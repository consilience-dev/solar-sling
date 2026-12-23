import { describe, expect, it } from 'vitest';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { closestApproach } from './checks';
import { orbitBeta } from './rails';
import { hazard, many, planets } from './testing-g4';

describe('triple', () => {
  const list = many('triple');
  const buoyOf = (s: SystemSpec) => s.bodies.find((b) => b.kind === 'station' && !b.anchor)!;
  const starsOf = (s: SystemSpec) =>
    s.bodies.filter((b) => b.kind === 'star').sort((a, b) => a.orbit!.a - b.orbit!.a);
  const ringOf = (b: BodySpec) => b.anchor!.ringRadius;

  it('marks the balance point of the close stars with a buoy, a snack pod and scrap', () => {
    for (const { spec } of list) {
      const buoy = buoyOf(spec);
      expect(buoy.orbit).toBeNull();
      expect(buoy.parent).toBe(-1);
      const prize = spec.pickups.filter((k) => k.body === buoy.id);
      const pod = prize.filter((k) => k.kind === 'snacks');
      expect(pod).toHaveLength(1);
      expect(pod[0]!.r).toBe(0);
      expect(prize.filter((k) => k.kind === 'scrap').length).toBeGreaterThanOrEqual(3);
    }
  });

  it('is a close pair and a distant third star, in stable proportions', () => {
    for (const { spec, seed } of list) {
      expect(starsOf(spec)).toHaveLength(3);
      const [a, b, third] = starsOf(spec) as [BodySpec, BodySpec, BodySpec];
      const inner = a.orbit!.a + b.orbit!.a;
      expect(inner, `seed ${seed}`).toBeGreaterThanOrEqual(70);
      expect(inner, `seed ${seed}`).toBeLessThanOrEqual(110);
      expect(a.orbit!.period).toBeCloseTo(b.orbit!.period, 6);
      // On opposite sides at all times, so the buoy between them is always the balance point.
      expect(closestApproach(spec, a.id, b.id), `seed ${seed}`).toBeCloseTo(inner, 3);
      expect(third.orbit!.a, `seed ${seed}`).toBeGreaterThanOrEqual(3 * inner);
      expect(closestApproach(spec, third.id, buoyOf(spec).id)).toBeGreaterThanOrEqual(3 * inner);
    }
  });

  it('has a third star that is a small red link of the outer chain', () => {
    for (const { spec, seed } of list) {
      const third = starsOf(spec)[2]!;
      expect(third.visual.type === 'star' && third.visual.tempK).toBeLessThanOrEqual(3700);
      expect(third.radius).toBeLessThanOrEqual(10);
      expect(third.anchor, `seed ${seed}`).not.toBeNull();
      // The gates share the outermost orbit. The outer chain keeps to that one and the next.
      const orbits = [...new Set(spec.bodies.filter((b) => b.orbit).map((b) => b.orbit!.a))];
      const outermost = orbits.sort((a, b) => b - a).slice(0, 2);
      expect(outermost, `seed ${seed}`).toContain(third.orbit!.a);
    }
  });

  // What sets it apart from the binary, whose planets are quick and whose suns have ordinary rings.
  it('has a whirling pair far quicker than all else, with rings that all but touch', () => {
    for (const { spec, seed } of list) {
      const [a, b, ...rest] = starsOf(spec) as [BodySpec, BodySpec, BodySpec];
      const others = [...rest, ...planets(spec)];
      const quickest = Math.max(...others.map((x) => orbitBeta(x.orbit!)));
      expect(orbitBeta(b.orbit!) + orbitBeta(a.orbit!), `seed ${seed}`).toBeGreaterThan(
        3 * quickest,
      );
      const between = a.orbit!.a + b.orbit!.a - ringOf(a) - ringOf(b);
      expect(between).toBeGreaterThan(0);
      expect(between).toBeLessThan(5);
    }
  });

  // checks.ts treats everything that travels together as one orbit, so the pair is only tested here.
  it('keeps all anchor rings apart', () => {
    for (const { spec, seed } of list) {
      const ringed = spec.bodies.filter((b) => b.anchor);
      for (const a of ringed) {
        for (const b of ringed) {
          if (b.id <= a.id) continue;
          const gap = closestApproach(spec, a.id, b.id);
          expect(gap, `seed ${seed}: ${a.name}, ${b.name}`).toBeGreaterThanOrEqual(
            ringOf(a) + ringOf(b),
          );
        }
      }
    }
  });

  // A normal link is at most 140 su. The dive to the pair is a little longer in some systems.
  it('has an inner chain that ends within a dive of the pair', () => {
    for (const { spec, seed } of list) {
      const pair = starsOf(spec).slice(0, 2);
      const edge = Math.max(...pair.map((b) => b.orbit!.a + ringOf(b)));
      const chain = spec.bodies.filter((b) => b.anchor && !pair.includes(b));
      const lowest = Math.min(...chain.map((b) => b.orbit!.a - ringOf(b)));
      expect(lowest - edge, `seed ${seed}`).toBeGreaterThan(0);
      expect(lowest - edge, `seed ${seed}`).toBeLessThanOrEqual(200);
    }
  });

  it('flares only above tier 0.4, and only around the third star', () => {
    for (const { spec, tier, seed } of list) {
      const flares = hazard(spec, 'flare');
      expect(flares, `seed ${seed}`).toHaveLength(tier > 0.4 ? 1 : 0);
      const [a, b, third] = starsOf(spec) as [BodySpec, BodySpec, BodySpec];
      for (const f of flares) {
        expect(f.body).toBe(third.id);
        expect(f.events.length).toBeGreaterThan(0);
        const toPair = third.orbit!.a - Math.max(...[a, b].map((x) => x.orbit!.a + ringOf(x)));
        for (const e of f.events) {
          expect(e.warn).toBeGreaterThanOrEqual(1.5);
          expect(e.range).toBeGreaterThan(ringOf(third));
          expect(e.range, `seed ${seed}`).toBeLessThan(toPair);
        }
      }
    }
  });

  it('comes in different scenes, turning either way', () => {
    const kinds = (s: SystemSpec) =>
      ['ice', 'lava', 'gasGiant']
        .filter((c) => planets(s).some((b) => b.visual.type === 'planet' && b.visual.class === c))
        .join();
    expect(new Set(list.map(({ spec }) => kinds(spec))).size).toBeGreaterThanOrEqual(4);
    expect(new Set(list.map(({ spec }) => starsOf(spec)[0]!.orbit!.dir)).size).toBe(2);
  });
});
