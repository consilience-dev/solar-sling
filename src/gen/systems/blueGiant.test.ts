import { describe, expect, it } from 'vitest';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { TAU } from '@/core';
import { orbitBeta } from './rails';
import { circles, dareAt, field, flightCost, hazard, many } from './testing-g4';

describe('blueGiant', () => {
  const list = many('blueGiant');
  const stars = (s: SystemSpec) => s.bodies.filter((b) => b.kind === 'star');
  const isWolfRayet = (b: BodySpec) =>
    b.visual.type === 'star' && b.visual.lumClass === 'wolfRayet';

  it('is a pair in about 3 of 10 systems, and the pair carries speed', () => {
    const pairs = list.filter(({ spec }) => stars(spec).length === 2);
    expect(pairs.length / list.length).toBeGreaterThan(0.15);
    expect(pairs.length / list.length).toBeLessThan(0.45);
    for (const { spec } of pairs) {
      const [a, b] = stars(spec) as [BodySpec, BodySpec];
      // Worked out from two speeds, so the last digit may differ.
      expect(a.orbit!.period / b.orbit!.period).toBeCloseTo(1, 12);
      const apart = a.orbit!.a + b.orbit!.a;
      expect(apart).toBeGreaterThanOrEqual(180);
      expect(apart).toBeLessThanOrEqual(240);
      const slowest = Math.min(orbitBeta(a.orbit!), orbitBeta(b.orbit!));
      // Faster than any link of the chains: the brave swing is the best one.
      const links = spec.bodies.filter((x) => x.orbit && x.kind !== 'star');
      expect(slowest).toBeGreaterThan(Math.max(...links.map((x) => orbitBeta(x.orbit!))));
    }
  });

  it('recharges boost only in the heat, and a swing can reach that light', () => {
    for (const { spec } of list) {
      for (const s of stars(spec)) {
        expect(s.scoop).toMatchObject({ resource: 'boost', rate: 0.12 });
        expect(s.scoop!.outer).toBeLessThan(s.heat!.radius);
        expect(s.scoop!.inner).toBeLessThan(s.anchor!.ringRadius);
      }
    }
  });

  it('has arcs of fuel in the light of one star that a ship at par can sweep alive', () => {
    for (const { spec, seed, tier } of list) {
      const lit = stars(spec).filter((s) => circles(spec, s, 'fuel').length > 0);
      expect(lit, `seed ${seed}`).toHaveLength(1);
      const [inner] = circles(spec, lit[0]!, 'fuel');
      const { onCircle, cooked } = dareAt(spec, lit[0]!, inner!, tier);
      expect(onCircle, `seed ${seed}`).toBe(true);
      expect(cooked, `seed ${seed}`).toBeGreaterThan(0.25);
      expect(cooked, `seed ${seed}`).toBeLessThan(0.9);
    }
  });

  it('keeps planets and rubble out of the heat, and exotic matter in the wind', () => {
    for (const { spec, seed } of list) {
      const hot = Math.max(...stars(spec).map((s) => (s.orbit?.a ?? 0) + s.heat!.radius));
      // Every link of the chains, wrecks and rubble included, stays in the cold with its whole ring.
      const links = spec.bodies.filter((b) => b.anchor && b.kind !== 'star');
      for (const b of links) {
        expect(b.orbit!.a - b.anchor!.ringRadius, `seed ${seed}`).toBeGreaterThan(hot);
      }
      for (const rock of hazard(spec, 'belt')[0]!.rocks) {
        expect(rock.r - rock.radius, `seed ${seed}`).toBeGreaterThan(hot);
      }
      const exotic = spec.pickups.filter((k) => k.kind === 'exotic');
      expect(exotic).toHaveLength(1);
      expect(exotic[0]!.angVel).not.toBe(0);
      const wind = field(spec, 'wind').find((f) => f.body === exotic[0]!.body)!;
      expect(exotic[0]!.r).toBeLessThan(wind.radius);
    }
  });

  it('has a wind that shoves, and a Wolf-Rayet star blows harder and further', () => {
    const singles = list.filter(({ spec }) => stars(spec).length === 1);
    const winds = singles.map(({ spec, tier }) => {
      const star = stars(spec)[0]!;
      const { strength, radius } = field(spec, 'wind')[0]!;
      // From the edge of the wind down to the surface, the push growing on the way.
      const width = radius - star.radius;
      const cost = flightCost(tier, width, (x) => (strength * x) / radius);
      return { wolfRayet: isWolfRayet(star), cost, reach: radius / star.radius };
    });
    const [fierce, mild] = [true, false].map((w) => winds.filter((x) => x.wolfRayet === w));
    expect(fierce!.length).toBeGreaterThan(0);
    expect(mild!.length).toBeGreaterThan(0);
    for (const { cost } of mild!) expect(cost).toBeGreaterThan(0.06);
    const least = (l: typeof winds, of: 'cost' | 'reach') => Math.min(...l.map((x) => x[of]));
    const most = (l: typeof winds, of: 'cost' | 'reach') => Math.max(...l.map((x) => x[of]));
    expect(least(fierce!, 'cost')).toBeGreaterThan(most(mild!, 'cost'));
    expect(least(fierce!, 'reach')).toBeGreaterThan(most(mild!, 'reach'));
  });

  it('does not repeat itself: rocks in rings, swarms and pinwheels, and different victims', () => {
    // The widest opening in the belt: narrow in a ring, wide between swarms and pinwheel arms.
    const openings = list.map(({ spec }) => {
      const { rocks } = hazard(spec, 'belt')[0]!;
      const angles = rocks.map((k) => ((k.angle0 % TAU) + TAU) % TAU).sort((a, b) => a - b);
      const gaps = angles.map((a, i) => (angles[i + 1] ?? angles[0]! + TAU) - a);
      return (Math.max(...gaps) * rocks.length) / TAU;
    });
    const share = (of: (x: number) => boolean) => openings.filter(of).length / openings.length;
    expect(share((x) => x < 2)).toBeGreaterThan(0.15);
    expect(share((x) => x > 2.5)).toBeGreaterThan(0.4);
    const kinds = (kind: BodySpec['kind']) =>
      list.filter(({ spec }) => spec.bodies.filter((b) => b.kind === kind && b.anchor).length >= 5);
    expect(kinds('station').length / list.length).toBeGreaterThan(0.1);
    expect(kinds('planet').length / list.length).toBeGreaterThan(0.3);
    expect(kinds('asteroid').length / list.length).toBeGreaterThan(0.1);
  });
});
