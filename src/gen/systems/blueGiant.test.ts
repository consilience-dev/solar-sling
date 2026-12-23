import { describe, expect, it } from 'vitest';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { orbitBeta } from './rails';
import { circles, expectDare, field, hazard, many, planets } from './testing-g4';

describe('blueGiant', () => {
  const list = many('blueGiant');
  const stars = (s: SystemSpec) => s.bodies.filter((b) => b.kind === 'star');

  it('is a pair in about 3 of 10 systems, and the pair carries speed', () => {
    const pairs = list.filter(({ spec }) => stars(spec).length === 2);
    expect(pairs.length / list.length).toBeGreaterThan(0.15);
    expect(pairs.length / list.length).toBeLessThan(0.45);
    for (const { spec } of pairs) {
      const [a, b] = stars(spec) as [BodySpec, BodySpec];
      expect(a.orbit!.period).toBe(b.orbit!.period);
      const apart = a.orbit!.a + b.orbit!.a;
      expect(apart).toBeGreaterThanOrEqual(180);
      expect(apart).toBeLessThanOrEqual(240);
      const slowest = Math.min(orbitBeta(a.orbit!), orbitBeta(b.orbit!));
      expect(slowest).toBeGreaterThan(orbitBeta(planets(spec).at(-1)!.orbit!));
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
      expectDare(spec, lit[0]!, inner!, tier, `seed ${seed}`);
    }
  });

  it('keeps planets and rubble out of the heat, and exotic matter in the wind', () => {
    for (const { spec, seed } of list) {
      const hot = Math.max(...stars(spec).map((s) => (s.orbit?.a ?? 0) + s.heat!.radius));
      for (const b of planets(spec)) expect(b.orbit!.a, `seed ${seed}`).toBeGreaterThan(hot);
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
});
