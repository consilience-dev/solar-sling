import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { PickupSpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { PI, tanh } from '@/core';
import { generateSystem } from './index';
import { lootTotals } from './pickups';
import { SAMPLE_CONTEXT, sampleNode } from './testing';

const FULL = ['sunlike', 'redDwarf', 'hotJupiter', 'brownDwarf', 'binary', 'outpost'] as const;
const SEEDS = 40;
const deg = (rad: number) => (rad * 180) / PI;
/** Units are not comparable between kinds, so compare each with the par total of a stage. */
const PAR = { fuel: 25, scrap: 35 };

/** The harvest arcs of a stage, per body and innermost first, without the prizes at their ends. */
function arcsOf(spec: SystemSpec): PickupSpec[][][] {
  const bodies = new Map<number, Map<number, PickupSpec[]>>();
  for (const k of spec.pickups) {
    if (k.body < 0 || (k.kind !== 'fuel' && k.kind !== 'scrap')) continue;
    const radii = bodies.get(k.body) ?? new Map<number, PickupSpec[]>();
    radii.set(k.r, [...(radii.get(k.r) ?? []), k]);
    bodies.set(k.body, radii);
  }
  return [...bodies.values()].map((radii) =>
    [...radii].sort(([a], [b]) => a - b).map(([, arc]) => arc),
  );
}
const worth = (arc: PickupSpec[]) =>
  arc.reduce((sum, k) => sum + k.amount / PAR[k.kind as 'fuel' | 'scrap'], 0);

describe.each(FULL)('harvest arcs, %s', (id) => {
  const specs = Array.from({ length: SEEDS }, (_, seed) =>
    generateSystem(sampleNode(id, seed, (seed % 4) / 3), SAMPLE_CONTEXT),
  );

  it('have 5 to 9 pickups over 60 to 150 degrees, with the last one worth double', () => {
    for (const arc of specs.flatMap(arcsOf).flat()) {
      expect(arc.length).toBeGreaterThanOrEqual(5);
      expect(arc.length).toBeLessThanOrEqual(9);
      const span = deg(Math.abs(arc.at(-1)!.angle0 - arc[0]!.angle0));
      expect(span).toBeGreaterThanOrEqual(59.9);
      expect(span).toBeLessThanOrEqual(150);
      const before = arc.filter((k) => k.kind === arc.at(-1)!.kind).at(-2)!;
      expect(arc.at(-1)!.amount).toBeCloseTo(2 * before.amount, 6);
    }
  });

  it('sit on circles at least 5 su apart between the anchor minimum and the ring', () => {
    let several = 0;
    let all = 0;
    for (const spec of specs) {
      for (const arcs of arcsOf(spec)) {
        const { minRadius, ringRadius } = spec.bodies[arcs[0]![0]!.body]!.anchor!;
        const radii = arcs.map((arc) => arc[0]!.r);
        expect(radii[0]).toBeGreaterThanOrEqual(minRadius);
        expect(radii.at(-1)).toBeLessThan(ringRadius);
        radii.slice(1).forEach((r, i) => {
          expect(r - radii[i]!).toBeGreaterThanOrEqual(5 - 1e-9);
        });
        // A star only has the one arc at the edge of its heat.
        if (spec.bodies[arcs[0]![0]!.body]!.heat) continue;
        all++;
        if (radii.length > 1) several++;
      }
    }
    // The hot Jupiter circles inside the ring of its star, so neither has room for much.
    expect(several / all).toBeGreaterThan(id === 'hotJupiter' ? 0.5 : 0.9);
  });

  it('are richest close in', () => {
    for (const arcs of specs.flatMap(arcsOf)) {
      for (const outer of arcs.slice(1)) expect(worth(arcs[0]!)).toBeGreaterThan(worth(outer));
    }
  });

  it('leave healing and rare finds at the innermost radius only', () => {
    for (const spec of specs) {
      expect([1, 2]).toContain(lootTotals(spec).snacks);
      const inner = new Map(arcsOf(spec).map((arcs) => [arcs[0]![0]!.body, arcs[0]![0]!.r]));
      for (const k of spec.pickups.filter((q) => q.kind === 'snacks')) {
        expect(k.r).toBe(inner.get(k.body));
      }
    }
  });

  it('are close enough together for a combo, even in a slow spin', () => {
    const window = 1.2;
    const slowSpin = 0.2;
    for (const arc of specs.flatMap(arcsOf).flat()) {
      const step = Math.abs(arc[1]!.angle0 - arc[0]!.angle0) * arc[0]!.r;
      expect(step / (C_SU * tanh(slowSpin))).toBeLessThan(window);
    }
  });
});

it('one hold can usually sweep all arcs of a body before the line overheats', () => {
  const sweeps: number[] = [];
  for (let seed = 0; seed < SEEDS; seed++) {
    for (const arcs of arcsOf(generateSystem(sampleNode('sunlike', seed), SAMPLE_CONTEXT))) {
      const outer = arcs.at(-1)!;
      sweeps.push(Math.abs(arcs[0]!.at(-1)!.angle0 - outer[0]!.angle0));
    }
  }
  sweeps.sort((a, b) => a - b);
  // Planets offer it as a rule. Three arcs around a small one are for a second visit.
  expect(sweeps[sweeps.length >> 1]).toBeLessThan(DEFAULT_BALANCE.ship.maxTetherAngle);
});

it('tells the view how much speed a stage offers', () => {
  const node = sampleNode('binary', 1);
  expect(generateSystem(node, SAMPLE_CONTEXT)).toHaveProperty('boostFactor', node.boostFactor);
});
