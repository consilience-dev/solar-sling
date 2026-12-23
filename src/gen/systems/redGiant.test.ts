import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { BodySpec, PickupSpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { atan2, hypot, tanh, wrapPi } from '@/core';
import { transitSim } from '@/sim/transit';
import { parEntryW } from './kit';
import { sampleNode, sampleParams } from './testing';
import {
  circles,
  field,
  flightCost,
  many,
  planets,
  type Sample,
  share,
  still,
  sweepHeat,
  worth,
} from './testing-giants';

describe('redGiant', () => {
  const list = many('redGiant');
  const star = (s: SystemSpec) => s.bodies[0]!;
  const links = (s: SystemSpec) => s.bodies.filter((b) => b.orbit && b.anchor);
  /** The body nearest to the star, where the inner chain ends its dive. */
  const ember = (s: SystemSpec) =>
    links(s).reduce((low, b) => (b.orbit!.a < low.orbit!.a ? b : low));
  const classOf = (b: BodySpec) => (b.visual.type === 'planet' ? b.visual.class : null);

  it('has a giant in the middle with every ring outside its hot gas, even at its largest', () => {
    for (const { spec, seed } of list) {
      const { radius, pulsation, anchor, heat, visual } = star(spec);
      expect(radius).toBeGreaterThanOrEqual(70);
      expect(radius).toBeLessThanOrEqual(180);
      expect(visual).toMatchObject({ lumClass: expect.stringMatching(/giant$/) });
      const swollen = radius * (1 + (pulsation?.amplitude ?? 0));
      expect(anchor!.ringRadius).toBeGreaterThan(swollen);
      expect(heat!.radius).toBeGreaterThan(swollen);
      for (const b of links(spec)) {
        const nearest = b.orbit!.a * (1 - b.orbit!.e) - b.anchor!.ringRadius;
        expect(nearest, `seed ${seed}, ${b.name}`).toBeGreaterThanOrEqual(1.65 * radius - 1e-9);
        expect(nearest, `seed ${seed}, ${b.name}`).toBeGreaterThan(heat!.radius);
      }
    }
  });

  it('brings the end of the dive close to the gas, and turns the first arc to meet the ship', () => {
    for (const { spec, seed } of list) {
      const { radius, orbit } = ember(spec);
      expect(radius).toBeLessThan(4);
      // Never further out than halfway from the gas to the rim, so that the skim is one hop away.
      const gas = star(spec).heat!.radius;
      expect((orbit!.a - gas) / (spec.radius - gas), `seed ${seed}`).toBeLessThan(0.5);
      const [, outer] = circles(spec, star(spec), 'fuel') as [PickupSpec[], PickupSpec[]];
      const { x, y } = transitSim.bodyState(spec, ember(spec).id, 9, { ...still });
      const ahead = orbit!.dir * wrapPi(outer[0]!.angle0 - atan2(y, x));
      expect(ahead, `seed ${seed}`).toBeGreaterThan(0.3);
      expect(ahead, `seed ${seed}`).toBeLessThan(1.6);
    }
  });

  it('finds a different scene from seed to seed', () => {
    const has = (kind: BodySpec['kind'], least: number) => (s: Sample) =>
      links(s.spec).filter((b) => b.kind === kind).length >= least;
    // A hot dwarf living off the wind, always as the ember.
    expect(share(list, has('whiteDwarf', 1))).toBeGreaterThan(0.1);
    expect(share(list, has('whiteDwarf', 1))).toBeLessThan(0.4);
    for (const { spec } of list.filter(has('whiteDwarf', 1))) {
      expect(ember(spec).kind).toBe('whiteDwarf');
      expect(has('whiteDwarf', 2)({ spec, tier: 0, seed: 0 })).toBe(false);
    }
    const count = (s: Sample, ...classes: string[]) =>
      planets(s.spec).filter((b) => classes.includes(classOf(b)!)).length;
    const giants = share(list, (s) => count(s, 'gasGiant', 'iceGiant') >= 2);
    const frozen = share(list, (s) => count(s, 'ice') >= 6);
    for (const part of [giants, frozen]) {
      expect(part).toBeGreaterThan(0.1);
      expect(part).toBeLessThan(0.5);
    }
  });

  it('has thawed worlds near the star and none that is still wet at the rim', () => {
    const near = { wet: 0, ice: 0 };
    for (const { spec } of list) {
      const inner = 1.65 * star(spec).radius;
      for (const b of planets(spec)) {
        const far = (b.orbit!.a - inner) / (spec.radius - inner);
        if (far > 0.62) expect(['ocean', 'desert', 'lava']).not.toContain(classOf(b));
        // Comets are ice wherever they are. They are smaller than any planet.
        if (far < 0.35 && b.radius > 2.2) near[classOf(b) === 'ice' ? 'ice' : 'wet']++;
      }
    }
    expect(near.wet).toBeGreaterThan(50);
    expect(near.ice).toBe(0);
  });

  // PG's testers lost whole hulls to this: a new player who does nothing, or who only holds on.
  it.each([
    ['does nothing', false],
    ['only holds on', true],
  ])('lets a ship that %s live, on every lane', (_, anchor) => {
    const { ship, run } = DEFAULT_BALANCE;
    for (const { spec, tier, seed } of list.slice(0, 24)) {
      const w = parEntryW(sampleParams(sampleNode('redGiant', seed, tier)));
      for (const lane of spec.entryLanes.keys()) {
        const s = transitSim.create(spec, { lane, w }, ship, { ...run.start }, DEFAULT_BALANCE);
        while (!s.outcome) transitSim.step(s, { anchor, steer: 0, boost: false });
        expect(s.outcome, `seed ${seed}, lane ${lane}`).toBe('exited');
      }
    }
  });

  it('is two chains of 9 to 14 bodies, with a ring close to the start of every lane', () => {
    for (const { spec, tier, seed } of list) {
      const pegs = spec.bodies.filter((b) => b.anchor);
      expect(pegs.length, `seed ${seed}`).toBeGreaterThanOrEqual(9);
      expect(pegs.length, `seed ${seed}`).toBeLessThanOrEqual(14);
      const speed = C_SU * tanh(parEntryW(sampleParams(sampleNode('redGiant', seed, tier))));
      for (const { offset } of spec.entryLanes) {
        const y0 = -Math.sqrt(spec.radius ** 2 - offset ** 2);
        const inRing = (flown: number) =>
          pegs.some((b) => {
            const at = transitSim.bodyState(spec, b.id, flown / speed, { ...still });
            return hypot(at.x - offset, at.y - y0 - flown) < b.anchor!.ringRadius;
          });
        const met = Array.from({ length: 101 }, (_, flown) => flown).some(inRing);
        expect(met, `seed ${seed}, lane at ${offset}`).toBe(true);
      }
    }
  });

  it('has a cool band in the ring of the star, to hold on in', () => {
    for (const { spec } of list) {
      const { heat, anchor } = star(spec);
      expect(heat!.radius).toBeLessThanOrEqual(0.75 * anchor!.ringRadius);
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
      const cooked = sweepHeat(spec, giant, inner, tier);
      expect(cooked, `seed ${seed}`).toBeGreaterThan(0.1);
      expect(cooked, `seed ${seed}`).toBeLessThan(0.9);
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
