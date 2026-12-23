import { describe, expect, it } from 'vitest';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { hypot } from '@/core';
import { transitSim, validateSpec } from '@/sim/transit';
import { ARCHETYPES, generateSystem } from './index';
import { parEntryW } from './kit';
import { lootTotals } from './pickups';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';
import {
  arcProblems,
  arcsAround,
  coast,
  enter,
  oneSwing,
  searchPlans,
  survived,
} from './testing-g6';

const SEEDS = 300;
const TIERS = [0, 0.35, 0.7, 1];
const LANES = [0, 1, 2];
/** Flights are slow: 3 lanes of these many seeds. */
const FLOWN = 150;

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
    Array.from({ length: steps }, (_, i) =>
      transitSim.bodyState(spec, b.id, i / 4, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 }),
    ),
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
      expect(new Set(spec.bodies.map((b) => b.orbit!.dir)).size, at).toBe(2);
      expect(validateSpec(spec), at).toEqual([]);
    }
    expect(counts.size).toBeGreaterThan(4);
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

  it('has harvest arcs around three or four stars, most with two radii or more', () => {
    let all = 0;
    let several = 0;
    for (const { seed, spec } of cases) {
      const hosts = starsOf(spec).filter((b) => arcsAround(spec, b.id).length > 0);
      expect(hosts.length, `seed ${seed}`).toBeGreaterThanOrEqual(3);
      expect(hosts.length, `seed ${seed}`).toBeLessThanOrEqual(4);
      for (const b of hosts) {
        expect(arcProblems(spec, b.id), `seed ${seed}`).toEqual([]);
        all++;
        if (arcsAround(spec, b.id).length > 1) several++;
      }
    }
    expect(several / all).toBeGreaterThan(0.9);
  });

  it('hides healing and rare finds at the innermost radius', () => {
    for (const { seed, spec } of cases) {
      const snacks = lootTotals(spec).snacks!;
      expect(snacks, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(snacks, `seed ${seed}`).toBeLessThanOrEqual(1.5);
      for (const k of spec.pickups.filter((k) => k.kind !== 'fuel' && k.kind !== 'scrap')) {
        expect(k.r, `seed ${seed}`).toBe(arcsAround(spec, k.body)[0]![0]!.r);
      }
    }
  });

  it('rarely needs the fixed layout', () => {
    const fixed = ARCHETYPES.cluster.fallback(sampleParams(nodeFor(0))).radius;
    expect(cases.filter(({ spec }) => spec.radius === fixed).length / SEEDS).toBeLessThan(0.02);
  });
});

describe('fairness, flown in the Transit sim', { timeout: 120_000 }, () => {
  it('lets at least 98% survive any lane, with no input and with one swing', () => {
    let idle = 0;
    let swing = 0;
    let reached = 0;
    for (const { w, spec } of cases.slice(0, FLOWN)) {
      for (const lane of LANES) {
        // A ship too slow to leave within two minutes is still alive.
        if (coast(enter(spec, lane, w)).outcome !== 'destroyed') idle++;
        const s = oneSwing(enter(spec, lane, w));
        if (s.outcome !== 'destroyed') swing++;
        if (s.tethers > 0) reached++;
      }
    }
    expect(idle / FLOWN / LANES.length).toBeGreaterThanOrEqual(0.98);
    expect(swing / FLOWN / LANES.length).toBeGreaterThanOrEqual(0.98);
    // Most lanes lead to a star.
    expect(reached / FLOWN / LANES.length).toBeGreaterThan(0.75);
  });

  it('offers a gain worth the visit', () => {
    const seeds = 8;
    // What a player of modest skill should find: `simpleFactor` in the balance table.
    const wanted = 0.6 * SAMPLE_CONTEXT.dwPar * nodeFor(0).boostFactor;
    const enough = 2 * wanted;
    let total = 0;
    for (let seed = 0; seed < seeds; seed++) {
      const node = nodeFor(seed, 0.4 + 0.05 * seed);
      const spec = generateSystem(node, SAMPLE_CONTEXT);
      const w = parEntryW(sampleParams(node));
      let best = 0;
      for (const lane of LANES) {
        if (best >= enough) break;
        for (const plan of searchPlans(spec, lane, w, {
          grid: 0.25,
          beam: 3,
          swings: 3,
          enough,
          bestOnly: true,
        })) {
          best = Math.max(best, plan.gain);
        }
      }
      total += best;
    }
    // The search is coarse. The certifier from B1 finds two to three times as much.
    expect(total / seeds).toBeGreaterThan(wanted);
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
