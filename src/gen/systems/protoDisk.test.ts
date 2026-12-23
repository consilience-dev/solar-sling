import { describe, expect, it } from 'vitest';
import type { SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { PI } from '@/core';
import { field, flightCost, hazard, many, type Sample, share } from './testing-g4';

const orbiters = (s: SystemSpec) => s.bodies.filter((b) => b.orbit !== null);

describe('protoDisk', () => {
  const list = many('protoDisk');

  it('has clear gaps of at least 30 su, each body riding one with its whole ring', () => {
    for (const { spec, seed } of list) {
      const annuli = field(spec, 'drag');
      expect([2, 3]).toContain(annuli.length);
      for (let i = 1; i < annuli.length; i++) {
        expect(annuli[i]!.inner - annuli[i - 1]!.outer, `seed ${seed}`).toBeGreaterThanOrEqual(30);
      }
      const riders = orbiters(spec);
      expect(riders.length, `seed ${seed}`).toBeGreaterThanOrEqual(10);
      for (const b of riders) {
        const [lo, hi] = [b.orbit!.a - b.anchor!.ringRadius, b.orbit!.a + b.anchor!.ringRadius];
        for (const g of annuli) expect(hi <= g.inner || lo >= g.outer, `seed ${seed}`).toBe(true);
      }
      expect(annuli.at(-1)!.outer).toBeLessThan(spec.radius);
    }
  });

  it('leads the inner chain across the gas, to molten worlds in the gaps', () => {
    const inGaps = ({ spec }: Sample) => {
      const outermost = field(spec, 'drag').at(-1)!;
      return orbiters(spec).filter((b) => b.orbit!.a < outermost.inner);
    };
    expect(share(list, (s) => inGaps(s).length >= 1)).toBeGreaterThan(0.97);
    expect(share(list, (s) => inGaps(s).length >= 3)).toBeGreaterThan(0.6);
    const worlds = list.flatMap(inGaps).filter((b) => b.kind === 'planet');
    const molten = worlds.filter((b) => b.visual.type === 'planet' && b.visual.class === 'lava');
    expect(molten.length / worlds.length).toBeGreaterThan(0.6);
  });

  it('arranges its gas in different ways', () => {
    const two = share(list, ({ spec }) => field(spec, 'drag').length === 2);
    expect(two).toBeGreaterThan(0.3);
    expect(two).toBeLessThan(0.7);
    // Some gaps hold one orbit and some two.
    const wide = share(list, ({ spec }) => {
      const annuli = field(spec, 'drag');
      return annuli.some((g, i) => i > 0 && g.inner - annuli[i - 1]!.outer > 90);
    });
    expect(wide).toBeGreaterThan(0.15);
    expect(wide).toBeLessThan(0.5);
  });

  it('costs 0.04 to 0.08 to cross the thick ring, less for a thin one, and far more to stay in', () => {
    for (const { spec, tier, seed } of list) {
      const [thick, ...thin] = field(spec, 'drag');
      const across = (g: typeof thick & {}) =>
        flightCost(tier, g.outer - g.inner, (_, p) => g.k * p);
      expect(across(thick!), `seed ${seed}`).toBeGreaterThan(0.039);
      expect(across(thick!), `seed ${seed}`).toBeLessThan(0.081);
      for (const g of thin) {
        expect(across(g), `seed ${seed}`).toBeGreaterThan(0.01);
        expect(across(g), `seed ${seed}`).toBeLessThan(0.03);
      }
      for (const g of [thick!, ...thin]) {
        const half = (g.k * PI * (g.inner + g.outer)) / 2 / C_SU;
        expect(half, `seed ${seed}`).toBeGreaterThan(0.2);
      }
    }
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
