import { describe, expect, it } from 'vitest';
import type { PickupSpec, SystemSpec } from '@/contracts/system';
import {
  circles,
  expectDare,
  field,
  flightCost,
  many,
  planets,
  type Sample,
  share,
  worth,
} from './testing-g4';

describe('redGiant', () => {
  const list = many('redGiant');
  const star = (s: SystemSpec) => s.bodies[0]!;

  it('has a giant in the middle with planets well clear of it, even at its largest', () => {
    for (const { spec, seed } of list) {
      const { radius, pulsation, anchor, visual } = star(spec);
      expect(radius).toBeGreaterThanOrEqual(70);
      expect(radius).toBeLessThanOrEqual(180);
      expect(visual).toMatchObject({ lumClass: expect.stringMatching(/giant$/) });
      const swollen = radius * (1 + (pulsation?.amplitude ?? 0));
      expect(anchor!.ringRadius).toBeGreaterThan(swollen);
      for (const b of planets(spec)) {
        expect(b.orbit!.a, `seed ${seed}`).toBeGreaterThanOrEqual(2.2 * radius);
        expect(b.orbit!.a - b.anchor!.ringRadius, `seed ${seed}`).toBeGreaterThan(swollen);
      }
    }
  });

  it('pulses in about 4 of 10 systems, and always at high tier', () => {
    const pulses = ({ spec }: Sample) => star(spec).pulsation !== null;
    expect(
      share(
        list.filter((s) => s.tier > 0.6),
        pulses,
      ),
    ).toBe(1);
    const calm = share(
      list.filter((s) => s.tier <= 0.6),
      pulses,
    );
    expect(calm).toBeGreaterThan(0.25);
    expect(calm).toBeLessThan(0.55);
  });

  it('offers fuel inside the heat, within reach of a swing', () => {
    for (const { spec } of list) {
      const { scoop, heat, anchor, pulsation, radius } = star(spec);
      expect(scoop!.resource).toBe('fuel');
      expect(scoop!.outer).toBeLessThan(heat!.radius);
      expect(scoop!.inner).toBeLessThan(anchor!.ringRadius);
      expect(scoop!.inner).toBeGreaterThan(radius * (1 + (pulsation?.amplitude ?? 0)));
    }
  });

  it('has two arcs of fuel in the hot gas, and a ship at par can sweep the rich one alive', () => {
    for (const { spec, tier, seed } of list) {
      const giant = star(spec);
      const { anchor } = giant;
      const arcs = circles(spec, giant, 'fuel');
      expect(arcs).toHaveLength(2);
      const [inner, outer] = arcs as [PickupSpec[], PickupSpec[]];
      expect(outer[0]!.r).toBeLessThan(anchor!.ringRadius);
      expect(outer[0]!.r - inner[0]!.r).toBeGreaterThanOrEqual(5);
      expect(worth(inner)).toBeGreaterThan(worth(outer));
      expectDare(spec, giant, inner, tier, `seed ${seed}`);
    }
  });

  it('has a wind that costs 0.03 to 0.06 to cross at par speed', () => {
    for (const { spec, tier } of list.slice(0, 24)) {
      const [wind] = field(spec, 'wind');
      const r = star(spec).radius;
      expect(wind!.radius).toBeCloseTo(3 * r, 9);
      const push = (x: number) => wind!.strength * (x / wind!.radius);
      const cost = flightCost(tier, wind!.radius - r, push);
      expect(cost).toBeGreaterThan(0.028);
      expect(cost).toBeLessThan(0.065);
    }
  });
});
