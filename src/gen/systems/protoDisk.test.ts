import { describe, expect, it } from 'vitest';
import { C_SU } from '@/contracts/units';
import { PI } from '@/core';
import { field, flightCost, hazard, many, planets } from './testing-g4';

describe('protoDisk', () => {
  const list = many('protoDisk');

  it('has clear gaps of at least 30 su, each planet riding one with its whole ring', () => {
    for (const { spec, seed } of list) {
      const annuli = field(spec, 'drag');
      expect([2, 3]).toContain(annuli.length);
      for (let i = 1; i < annuli.length; i++) {
        expect(annuli[i]!.inner - annuli[i - 1]!.outer, `seed ${seed}`).toBeGreaterThanOrEqual(30);
      }
      expect([2, 3]).toContain(planets(spec).length);
      for (const b of planets(spec)) {
        const [lo, hi] = [b.orbit!.a - b.anchor!.ringRadius, b.orbit!.a + b.anchor!.ringRadius];
        for (const g of annuli) expect(hi <= g.inner || lo >= g.outer, `seed ${seed}`).toBe(true);
      }
      expect(annuli.at(-1)!.outer).toBeLessThan(spec.radius);
    }
  });

  it('costs 0.04 to 0.08 to cross and about 0.3 for half an orbit', () => {
    const halves: number[] = [];
    for (const { spec, tier } of list) {
      for (const g of field(spec, 'drag')) {
        const cost = (length: number) => flightCost(tier, length, (_, p) => g.k * p);
        const across = cost(g.outer - g.inner);
        expect(across).toBeGreaterThan(0.039);
        expect(across).toBeLessThan(0.081);
        halves.push((g.k * PI * (g.inner + g.outer)) / 2 / C_SU);
      }
    }
    const mean = halves.reduce((a, b) => a + b, 0) / halves.length;
    expect(mean).toBeGreaterThan(0.25);
    expect(mean).toBeLessThan(0.45);
  });

  it('keeps all fuel in the gas and none of the gas in the heat', () => {
    for (const { spec } of list) {
      const annuli = field(spec, 'drag');
      const star = spec.bodies[0]!;
      const widest = annuli.reduce((a, b) => (b.outer - b.inner > a.outer - a.inner ? b : a));
      expect(star.scoop).toMatchObject({ resource: 'fuel', inner: widest.inner });
      expect(star.scoop!.outer).toBe(widest.outer);
      expect(star.scoop!.inner).toBeGreaterThan(star.heat!.radius);
      for (const k of spec.pickups) {
        if (k.kind === 'fuel') {
          expect(annuli.some((g) => g !== widest && k.r > g.inner && k.r < g.outer)).toBe(true);
        }
      }
      for (const h of hazard(spec, 'belt')) {
        for (const rock of h.rocks) {
          expect(annuli.some((g) => rock.r > g.inner && rock.r < g.outer)).toBe(true);
        }
      }
    }
  });
});
