import { describe, expect, it } from 'vitest';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { hypot } from '@/core';
import { validateSpec } from '@/sim/transit';
import { ARCHETYPES, generateSystem } from './index';
import { parEntryW } from './kit';
import { bodyPos } from './rails';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';
import { coast, enter, oneSwing, searchPlans, survived } from './testing-g6';

const SEEDS = 300;
const TIERS = [0, 0.35, 0.7, 1];
const LANES = [0, 1, 2];

const nodeFor = (seed: number, tier = TIERS[seed % TIERS.length]!) =>
  sampleNode('cluster', seed, tier);
const cases = Array.from({ length: SEEDS }, (_, seed) => {
  const node = nodeFor(seed);
  return {
    seed,
    w: parEntryW(sampleParams(node)),
    spec: generateSystem(node, SAMPLE_CONTEXT),
  };
});
const starsOf = (s: SystemSpec) => s.bodies.filter((b) => b.kind === 'star');
const tempOf = (b: BodySpec) => (b.visual.type === 'star' ? b.visual.tempK : 0);

/** Plain sampling, independent of the shortcuts the generator takes. */
function spacingProblems(spec: SystemSpec): string[] {
  const bad: string[] = [];
  const stars = starsOf(spec);
  const steps = 480;
  const paths = stars.map((b) =>
    Array.from({ length: steps }, (_, i) => bodyPos(spec.bodies, b.id, i / 4, { x: 0, y: 0 })),
  );
  for (const [i, a] of stars.entries()) {
    for (const [j, b] of stars.entries()) {
      if (j <= i) continue;
      let nearest = Infinity;
      let overlap = 0;
      for (let k = 0; k < steps; k++) {
        const [p, q] = [paths[i]![k]!, paths[j]![k]!];
        const d = hypot(p.x - q.x, p.y - q.y);
        nearest = Math.min(nearest, d);
        if (d < a.anchor!.ringRadius + b.anchor!.ringRadius) overlap++;
      }
      if (nearest < 0.6 * (a.heat!.radius + b.heat!.radius)) bad.push(`${a.name}, ${b.name} close`);
      if (overlap / steps > 0.2) bad.push(`${a.name}, ${b.name} overlap`);
    }
  }
  return bad;
}

describe('cluster layout', () => {
  it('is 6 to 12 mixed stars, some in tight pairs, turning both ways', () => {
    const counts = new Set<number>();
    for (const { seed, spec } of cases) {
      const stars = starsOf(spec);
      counts.add(stars.length);
      const at = `seed ${seed}`;
      expect(stars.length, at).toBeGreaterThanOrEqual(6);
      expect(stars.length, at).toBeLessThanOrEqual(12);
      expect(new Set(stars.map((b) => b.name)).size, at).toBe(stars.length);
      const buoys = spec.bodies.filter((b) => b.kind === 'station');
      expect(buoys.length, at).toBeGreaterThanOrEqual(1);
      expect(buoys.length, at).toBeLessThanOrEqual(3);
      for (const buoy of buoys) {
        expect(spec.bodies.filter((b) => b.parent === buoy.id)).toHaveLength(2);
      }
      expect(spec.bodies.length).toBe(stars.length + buoys.length);
      expect(Math.max(...spec.bodies.map((b) => b.orbit!.e)), at).toBeLessThanOrEqual(0.5);
      expect(validateSpec(spec), at).toEqual([]);
    }
    expect(counts.size).toBeGreaterThan(4);
    const senses = cases.filter(
      ({ spec }) => new Set(spec.bodies.map((b) => b.orbit!.dir)).size === 2,
    );
    expect(senses.length / SEEDS).toBeGreaterThan(0.9);
  });

  it('keeps stars apart for two minutes, and their rings mostly separate', () => {
    for (const { seed, spec } of cases) expect(spacingProblems(spec), `seed ${seed}`).toEqual([]);
  });

  it('puts boost scoops on the two hottest stars, inside their heat', () => {
    for (const { spec } of cases) {
      const stars = starsOf(spec).sort((a, b) => tempOf(b) - tempOf(a));
      expect(stars.map((b) => b.scoop !== null)).toEqual(stars.map((_, i) => i < 2));
      for (const b of stars.slice(0, 2)) {
        expect(b.scoop!.resource).toBe('boost');
        expect(b.scoop!.outer).toBeLessThan(b.heat!.radius);
        expect(b.scoop!.outer).toBeGreaterThan(b.anchor!.minRadius);
      }
    }
  });

  it('rarely needs the fixed layout', () => {
    const fixed = ARCHETYPES.cluster.fallback(sampleParams(nodeFor(0))).radius;
    expect(cases.filter(({ spec }) => spec.radius === fixed).length / SEEDS).toBeLessThan(0.02);
  });
});

describe('fairness, flown in the Transit sim', () => {
  it('lets at least 98% survive any lane, with no input and with one swing', () => {
    let idle = 0;
    let swing = 0;
    for (const { w, spec } of cases) {
      for (const lane of LANES) {
        // A ship too slow to leave within two minutes is still alive.
        if (coast(enter(spec, lane, w)).outcome !== 'destroyed') idle++;
        if (oneSwing(enter(spec, lane, w)).outcome !== 'destroyed') swing++;
      }
    }
    expect(idle / SEEDS / LANES.length).toBeGreaterThanOrEqual(0.98);
    expect(swing / SEEDS / LANES.length).toBeGreaterThanOrEqual(0.98);
  });

  it('puts a star within reach of most lanes', () => {
    let reached = 0;
    for (const { w, spec } of cases) {
      for (const lane of LANES) if (oneSwing(enter(spec, lane, w)).tethers > 0) reached++;
    }
    expect(reached / SEEDS / LANES.length).toBeGreaterThan(0.75);
  });

  it('offers a gain worth the visit', () => {
    const seeds = 8;
    let total = 0;
    for (let seed = 0; seed < seeds; seed++) {
      const node = nodeFor(seed, 0.4 + 0.05 * seed);
      const spec = generateSystem(node, SAMPLE_CONTEXT);
      const w = parEntryW(sampleParams(node));
      const plans = LANES.flatMap((lane) =>
        searchPlans(spec, lane, w, { grid: 0.2, beam: 3, swings: 2 }),
      );
      total += Math.max(0, ...plans.filter((q) => Math.abs(q.exitBearing) < 1).map((q) => q.gain));
    }
    expect(total / seeds).toBeGreaterThan(SAMPLE_CONTEXT.dwPar);
  });

  it('has a fallback that is just as fair', () => {
    for (const tier of TIERS) {
      const p = sampleParams(nodeFor(3, tier));
      const spec = ARCHETYPES.cluster.fallback(p);
      expect(spacingProblems(spec)).toEqual([]);
      for (const lane of LANES) {
        expect(survived(coast(enter(spec, lane, parEntryW(p)))), `lane ${lane}`).toBe(true);
      }
    }
  });

  it.todo('certifies 40 seeds in at most 3 attempts (needs the certifier from B1)');
});
