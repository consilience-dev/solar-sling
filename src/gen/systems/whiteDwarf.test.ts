import { describe, expect, it } from 'vitest';
import type { SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { cos, hypot, PI, sin, TAU, tanh, wrapPi } from '@/core';
import { transitSim } from '@/sim/transit';
import { chainGain } from './chains';
import { generateSystem } from './index';
import { parEntryW, parTime } from './kit';
import { parGain } from './kit-giants';
import { orbitBeta } from './rails';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';
import { hazard, many, still } from './testing-giants';

describe('whiteDwarf', () => {
  const list = many('whiteDwarf');
  const dwarf = (s: SystemSpec) => s.bodies.find((b) => b.kind === 'whiteDwarf')!;
  const belt = (s: SystemSpec) => hazard(s, 'belt')[0]!;
  const rockRate = (h: ReturnType<typeof belt>, r: number) =>
    h.dir * h.angVelRef * (h.rRef / r) ** 1.5;

  /** Flies straight past the dwarf at par speed, closest at the minimum tether radius at time `t0`. */
  function reachesMinimum(s: SystemSpec, tier: number, heading: number, t0: number): boolean {
    const h = belt(s);
    const speed = C_SU * tanh(parEntryW(sampleParams(sampleNode('whiteDwarf', 0, tier))));
    const min = dwarf(s).anchor!.minRadius + 0.2;
    for (let back = 26; back >= 0; back -= 0.25) {
      const x = min * cos(heading) + back * sin(heading);
      const y = min * sin(heading) - back * cos(heading);
      const t = t0 - back / speed;
      for (const rock of h.rocks) {
        const angle = rock.angle0 + rockRate(h, rock.r) * t;
        const gap = hypot(rock.r * cos(angle) - x, rock.r * sin(angle) - y);
        if (gap <= rock.radius + SHIP_RADIUS_SU) return false;
      }
    }
    return true;
  }

  it('lets a ship through to the tightest swing at least once per rock period', () => {
    for (const { spec, tier, seed } of list) {
      const h = belt(spec);
      const period = TAU / h.angVelRef;
      for (let turn = 0; turn < 3; turn++) {
        const open = Array.from({ length: 40 }, (_, i) => (turn + i / 40) * period).some((t) =>
          reachesMinimum(spec, tier, 0.7, t),
        );
        expect(open, `seed ${seed}, period ${turn}`).toBe(true);
      }
    }
  });

  it('has clear lanes between the rubble rings, with scrap in them', () => {
    for (const { spec } of list) {
      const { rocks } = belt(spec);
      for (const { r, radius } of rocks) {
        expect(r - radius).toBeGreaterThan(8.5);
        expect(r + radius).toBeLessThan(23.5);
      }
      const inLanes = spec.pickups.filter(
        // The lane loot drifts along with the rubble. A sweep that stands still is filler from the stage.
        (k) => k.kind === 'scrap' && k.body === dwarf(spec).id && k.r < 22 && k.angVel !== 0,
      );
      expect(inLanes).toHaveLength(12);
      for (const { r } of inLanes) {
        for (const rock of rocks) {
          expect(Math.abs(rock.r - r)).toBeGreaterThan(rock.radius + SHIP_RADIUS_SU);
        }
      }
    }
  });

  it('moves in about a third of systems, never above 0.45 c, and then outruns everything else', () => {
    const moving = list.filter(({ spec }) => dwarf(spec).orbit);
    expect(moving.length / list.length).toBeGreaterThan(0.2);
    expect(moving.length / list.length).toBeLessThan(0.5);
    for (const { spec } of moving) {
      const speed = orbitBeta(dwarf(spec).orbit!);
      expect(speed).toBeLessThanOrEqual(0.45);
      for (const b of spec.bodies) {
        if (b !== dwarf(spec) && b.orbit) expect(speed).toBeGreaterThan(orbitBeta(b.orbit));
      }
    }
    const node = { ...sampleNode('whiteDwarf', moving[0]!.seed, 0.7), boostFactor: 6 };
    const wild = generateSystem(node, SAMPLE_CONTEXT);
    const { orbit } = dwarf(wild);
    expect(orbitBeta(orbit!)).toBeLessThanOrEqual(0.45 + 1e-9);
  });

  /** Bodies on the orbit next to a resting dwarf: well inside the chains and quicker than all of them. */
  const close = (s: SystemSpec) => {
    const orbiters = s.bodies.filter((b) => b.orbit).sort((a, b) => a.orbit!.a - b.orbit!.a);
    return orbiters.filter((b) => b.orbit!.a === orbiters[0]!.orbit!.a);
  };
  const lone = list.filter(({ spec }) => !dwarf(spec).orbit);

  it('has a quick giant or two shards of a world close by when there is no companion', () => {
    let giants = 0;
    for (const { spec, seed } of lone) {
      const near = close(spec);
      const quickest = orbitBeta(near[0]!.orbit!);
      if (near[0]!.kind === 'planet') {
        giants++;
        expect(near, `seed ${seed}`).toHaveLength(1);
        expect(near[0]!.radius).toBeGreaterThan(dwarf(spec).radius);
      } else {
        expect(near.map((b) => b.kind)).toEqual(['asteroid', 'asteroid']);
        const [a, b] = near.map((n) => n.orbit!.meanAnomaly0);
        expect(Math.abs(wrapPi(a! - b!))).toBeCloseTo(PI, 6);
      }
      const rest = spec.bodies.filter((b) => b.orbit && !near.includes(b));
      for (const b of rest) {
        expect(orbitBeta(b.orbit!)).toBeLessThan(quickest);
        expect(b.orbit!.a - near[0]!.orbit!.a).toBeGreaterThan(50);
      }
    }
    expect(giants / lone.length).toBeGreaterThan(0.3);
    expect(giants / lone.length).toBeLessThan(0.7);
  });

  it('brings what circles in the middle to the side where it climbs as a ship at par arrives', () => {
    for (const { spec, tier, seed } of list) {
      const body = dwarf(spec).orbit ? dwarf(spec) : close(spec)[0]!;
      const { orbit } = body;
      const crossing = parTime(sampleParams(sampleNode('whiteDwarf', seed, tier)), spec.radius);
      const swing = 2;
      const turned = orbit!.meanAnomaly0 + (TAU * (crossing + swing)) / orbit!.period;
      // Zero is where the orbit runs straight coreward for one sense of rotation, and PI for the other.
      const off = wrapPi(orbit!.dir * turned - (orbit!.dir > 0 ? 0 : PI));
      expect(Math.abs(off), `seed ${seed}`).toBeLessThan(0.21);
    }
  });

  it('is built from 11 to 14 swingable bodies with names of their own', () => {
    for (const { spec } of list) {
      const swings = spec.bodies.filter((b) => b.anchor);
      expect(swings.length).toBeGreaterThanOrEqual(11);
      expect(swings.length).toBeLessThanOrEqual(14);
      expect(new Set(spec.bodies.map((b) => b.name)).size).toBe(spec.bodies.length);
    }
  });

  it('is mostly made of a different kind of body from one system to the next', () => {
    const common = new Set(
      list.map(({ spec }) => {
        const count = new Map<string, number>();
        for (const { visual, orbit } of spec.bodies) {
          if (!orbit) continue;
          const kind = visual.type === 'planet' ? visual.class : visual.type;
          count.set(kind, (count.get(kind) ?? 0) + 1);
        }
        return [...count].sort((a, b) => b[1] - a[1])[0]![0];
      }),
    );
    for (const kind of ['asteroid', 'ice', 'station']) expect(common).toContain(kind);
  });

  it('is two chains that together give 2.4 times par', () => {
    for (const { spec, tier, seed } of list.slice(0, 40)) {
      const par = parGain(sampleParams(sampleNode('whiteDwarf', seed, tier)));
      const links = spec.bodies.filter((b) => b.anchor);
      expect(chainGain(links) / par, `seed ${seed}`).toBeGreaterThan(2.35);
    }
  });

  it('has a ring within 100 su of the start of every lane', () => {
    for (const { spec, tier, seed } of list.slice(0, 40)) {
      const speed = C_SU * tanh(parEntryW(sampleParams(sampleNode('whiteDwarf', seed, tier))));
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

  it('gets more rocks with the tier', () => {
    const rocks = (tier: number) =>
      Array.from({ length: 16 }, (_, seed) =>
        hazard(generateSystem(sampleNode('whiteDwarf', seed, tier), SAMPLE_CONTEXT), 'belt'),
      )
        .flat()
        .reduce((n, h) => n + h.rocks.length, 0);
    expect(rocks(1)).toBeGreaterThan(1.4 * rocks(0));
  });
});
