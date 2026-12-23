import { describe, expect, it } from 'vitest';
import type { SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { cos, hypot, sin, TAU, tanh } from '@/core';
import { generateSystem } from './index';
import { parEntryW } from './kit';
import { orbitBeta } from './rails';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';
import { hazard, many } from './testing-g4';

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
        (k) => k.kind === 'scrap' && k.body === dwarf(spec).id && k.r < 22,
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
});
