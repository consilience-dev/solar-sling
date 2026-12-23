import { describe, expect, it } from 'vitest';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { asin, atan2, atanh, hypot, tanh, wrapPi } from '@/core';
import { transitSim, validateSpec } from '@/sim/transit';
import { passThroughLane } from './checks';
import { ARCHETYPES, generateSystem } from './index';
import { parEntryW } from './kit';
import { lootTotals } from './pickups';
import { playReport } from './pilot-g6';
import { maxBeta } from './rails';
import { TABLES } from './tables';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';
import { arcProblems, arcsAround, coast, enter, oneSwing, survived } from './testing-g6';

const SEEDS = 300;
const TIERS = [0, 0.35, 0.7, 1];
const LANES = [0, 1, 2];
const HOLD = { anchor: true, steer: 0, boost: false };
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

const buoysOf = (s: SystemSpec) => s.bodies.filter((b) => b.kind === 'station');
/** The lane a ship takes when the player chooses nothing. */
const defaultLane = (spec: SystemSpec, seed: number) =>
  passThroughLane(spec, sampleParams(nodeFor(seed)));

const placeAt = (spec: SystemSpec, id: number, t: number) =>
  transitSim.bodyState(spec, id, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });

/** Plain sampling, independent of the shortcuts the generator takes. */
function spacingProblems(spec: SystemSpec): string[] {
  const bad: string[] = [];
  const stars = starsOf(spec);
  const steps = 480;
  const paths = stars.map((b) =>
    Array.from({ length: steps }, (_, i) => placeAt(spec, b.id, i / 4)),
  );
  for (const [i, a] of stars.entries()) {
    for (const [j, b] of stars.entries()) {
      if (j <= i) continue;
      let nearest = Infinity;
      for (let k = 0; k < steps; k++) {
        const [p, q] = [paths[i]![k]!, paths[j]![k]!];
        nearest = Math.min(nearest, hypot(p.x - q.x, p.y - q.y));
      }
      if (nearest < a.anchor!.ringRadius + b.anchor!.ringRadius) bad.push(`${a.name}, ${b.name}`);
    }
  }
  return bad;
}

/** Holds a pilot can choose from, s. */
const HOLDS = [1, 2, 3];
/** The kit measures gaps at the grab. During the hold the stars move on by up to this much, su. */
const DRIFT = 10;
/** Their direction of motion turns a little in that time too, rad. */
const TURN = 0.05;
/** A pilot can turn this far onto a link toward the centre, rad: the kit's limit for the first one. */
const INWARD = 0.8;

/** True when `links` more swings in a row are possible from this star, by the kit's rules for a link. */
function hasChain(spec: SystemSpec, from: BodySpec, t: number, w: number, links: number): boolean {
  const speed = C_SU * tanh(w);
  const { gap: allowed, maxOff } = TABLES.chain;
  const ringOf = (b: BodySpec) => b.anchor!.ringRadius;
  const walk = (b: BodySpec, now: number, seen: readonly number[]): boolean => {
    if (seen.length > links) return true;
    return HOLDS.some((hold) => {
      const left = now + hold;
      const p = placeAt(spec, b.id, left);
      return starsOf(spec).some((o) => {
        if (seen.includes(o.id)) return false;
        const soon = placeAt(spec, o.id, left);
        const flight = (hypot(soon.x - p.x, soon.y - p.y) - ringOf(b) - ringOf(o)) / speed;
        const q = placeAt(spec, o.id, left + Math.max(0, flight));
        const [dx, dy] = [q.x - p.x, q.y - p.y];
        const far = hypot(dx, dy);
        const gap = far - ringOf(b) - ringOf(o);
        if (gap < allowed[0] - DRIFT || gap > allowed[1] + DRIFT) return false;
        const turn = Math.abs(wrapPi(atan2(dy, dx) - atan2(p.vy, p.vx)));
        const off = turn - asin(Math.min(1, ringOf(o) / far));
        // Links that lead toward the centre may turn further.
        const inward = hypot(q.x, q.y) < hypot(p.x, p.y) - ringOf(o);
        if (off > (inward ? INWARD : maxOff) + TURN) return false;
        return walk(o, left + flight, [...seen, o.id]);
      });
    });
  };
  return walk(from, t, [from.id]);
}

describe('cluster layout', () => {
  it('is 9 to 14 stars, some in tight pairs, some running against the others', () => {
    const cores = new Set<string>();
    for (const { seed, spec } of cases) {
      const at = `seed ${seed}`;
      const stars = starsOf(spec);
      expect(validateSpec(spec), at).toEqual([]);
      expect(stars.length, at).toBeGreaterThanOrEqual(9);
      expect(stars.length, at).toBeLessThanOrEqual(14);
      expect(new Set(stars.map((b) => b.name)).size, at).toBe(stars.length);
      const buoys = buoysOf(spec);
      expect([1, 2], at).toContain(buoys.length);
      for (const buoy of buoys) {
        const pair = spec.bodies.filter((b) => b.parent === buoy.id);
        expect(pair, at).toHaveLength(2);
        const rings = pair[0]!.anchor!.ringRadius + pair[1]!.anchor!.ringRadius;
        const apart = pair[0]!.orbit!.a + pair[1]!.orbit!.a;
        expect(apart, at).toBeGreaterThan(rings);
        expect(apart, at).toBeLessThan(1.2 * rings);
      }
      expect(new Set(spec.bodies.flatMap((b) => b.orbit?.dir ?? [])).size, at).toBe(2);
      expect(spec.bodies.length, at).toBe(stars.length + buoys.length);
      const runners = stars.filter((b) => b.parent < 0 && b.orbit!.a < 130).length;
      cores.add(`${buoys.length} pairs, ${runners > 0 ? 'runners' : 'none'}`);
    }
    expect(cores.size).toBe(3);
  });

  it('keeps the rings of all stars apart for two minutes', () => {
    for (const { seed, spec } of cases) expect(spacingProblems(spec), `seed ${seed}`).toEqual([]);
  });

  it('offers twice par in all, and no star more than 0.35 of that', () => {
    for (const { seed, spec } of cases) {
      const node = nodeFor(seed);
      const par = SAMPLE_CONTEXT.dwPar * node.boostFactor;
      const gains = starsOf(spec).map((b) => atanh(maxBeta(spec.bodies, b.id)) / par);
      const sum = gains.reduce((a, b) => a + b, 0);
      expect(sum, `seed ${seed}`).toBeCloseTo(2, 1);
      expect(Math.max(...gains), `seed ${seed}`).toBeLessThan(0.35 * 2);
    }
  });

  it('has a chain of at least four more swings from the star at the centre lane', () => {
    let good = 0;
    for (const { w, spec } of cases) {
      const s = enter(spec, 1, w);
      while (s.tethers === 0 && s.t < 5) transitSim.step(s, HOLD);
      if (hasChain(spec, spec.bodies[s.tBody]!, s.t, w, 4)) good++;
    }
    expect(good / SEEDS).toBeGreaterThanOrEqual(0.98);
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

  it('leaves the outer part of a small ring cool', () => {
    for (const b of cases.flatMap(({ spec }) => starsOf(spec))) {
      if (b.anchor!.ringRadius <= 28) {
        expect(b.heat!.radius).toBeLessThan(0.85 * b.anchor!.ringRadius);
      }
    }
  });

  it('has harvest arcs along the chains and in the core, most small stars with two radii or more', () => {
    let all = 0;
    let several = 0;
    for (const { seed, spec } of cases) {
      const hosts = starsOf(spec).filter((b) => arcsAround(spec, b.id).length > 0);
      expect(hosts.length, `seed ${seed}`).toBeGreaterThanOrEqual(4);
      expect(hosts.length, `seed ${seed}`).toBeLessThanOrEqual(7);
      for (const b of hosts) {
        expect(arcProblems(spec, b.id), `seed ${seed}`).toEqual([]);
        // Around the hot giants of the core only the edge of the heat is left, so they may have just one.
        if (b.anchor!.ringRadius > 28) continue;
        all++;
        if (arcsAround(spec, b.id).length > 1) several++;
      }
    }
    expect(several / all).toBeGreaterThan(0.9);
  });

  it('hides healing and rare finds at the innermost radius', () => {
    for (const { seed, spec } of cases) {
      expect([1, 2]).toContain(lootTotals(spec).snacks);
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
    // Every lane leads to a star.
    expect(reached).toBe(FLOWN * LANES.length);
  });

  it('leaves the default lane unharmed with no input', () => {
    for (const { seed, w, spec } of cases) {
      const s = coast(enter(spec, defaultLane(spec, seed), w));
      expect(s.outcome, `seed ${seed}`).toBe('exited');
      expect(s.damageTaken, `seed ${seed}`).toBe(0);
    }
  });

  it('gives the first grab within 3 seconds on every lane', () => {
    for (const { seed, w, spec } of cases) {
      for (const lane of LANES) {
        const s = enter(spec, lane, w);
        while (s.tethers === 0 && s.t < 3) transitSim.step(s, HOLD);
        expect(s.tethers, `seed ${seed}, lane ${lane}`).toBe(1);
      }
    }
  });

  describe('offers a gain worth the visit', () => {
    // What a player of modest skill should find: `simpleFactor` in the balance table, in units of par.
    // The pilot flies whole chains, so this holds whatever a single swing pays under the current rules.
    const wanted = 0.6;
    const sure = { reels: [0], grid: 0.05, miss: 0, follow: 0, link: 1 };
    const seeds = [0, 1, 2, 3];
    // These flights are slow. One test per system keeps each well inside the time limit on a busy machine.
    const flown = new Map<number, number[]>();
    const scoresOf = (seed: number): number[] => {
      let scores = flown.get(seed);
      if (!scores) {
        const node = nodeFor(seed, 0.4 + 0.1 * seed);
        const spec = generateSystem(node, SAMPLE_CONTEXT);
        const p = sampleParams(node);
        scores = LANES.map((lane) => playReport(spec, p, lane, { skill: sure }).score);
        flown.set(seed, scores);
      }
      return scores;
    };

    it.each(seeds)('something on every lane of system %i', (seed) => {
      expect(Math.min(...scoresOf(seed))).toBeGreaterThan(0);
    });

    it('enough on average', () => {
      const scores = seeds.flatMap(scoresOf);
      expect(scores.reduce((sum, x) => sum + x, 0) / scores.length).toBeGreaterThan(wanted);
    });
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
