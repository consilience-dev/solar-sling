import { describe, expect, it } from 'vitest';
import type { GalaxyMap } from '@/contracts/galaxy';
import type { RunState } from '@/contracts/run';
import { cosh, sinh } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import * as api from './index';
import { B as BASE, config, makeMap } from './test-fixtures';

/** The hand calculations assume a stage of 40 s, whatever the solver's current limit is. */
const B: typeof BASE = { ...BASE, par: { ...BASE.par, aceMaxSeconds: 40 } };

const none = () => null;
const ship = (w: number, snacks: number): RunState => {
  const run = api.createRun(config(), B);
  return Object.assign(run, { w, res: { ...run.res, snacks } });
};

/** One Transit of the estimate: 40 s at 0.002 rations per second, divided by gamma. */
const transit = (w: number) => 0.08 / cosh(w);

/** Home (0), then 1 or 2, then the finale (3). Tau* is 1,000 years, legs 500 and 1,000 ly. */
function threeLayers(): GalaxyMap {
  const map = makeMap(3, 2);
  map.tauStarYears = 1000;
  map.parW = [0.3, 0.8, 1.3];
  for (const e of map.edges) e.legLy = e.from === 0 ? 500 : 1000;
  return map;
}

/** Tries every route one by one. */
function bruteForce(run: RunState, map: GalaxyMap, gains: number[]): number {
  const last = map.layers.length - 1;
  const visit = (id: number, layer: number, w: number, s: number, low: number): number => {
    if (layer === last) return low;
    const w2 = Math.min(map.parW[layer + 1]! + 0.6, B.run.maxW, w + gains[id]!);
    const fed = Math.min(8, s + B.par.parSnackIncome) - transit(w);
    let best = Number.NEGATIVE_INFINITY;
    for (const e of map.edges.filter((edge) => edge.from === id)) {
      const s2 = fed - e.legLy / (map.tauStarYears * sinh(w2));
      best = Math.max(best, visit(e.to, layer + 1, w2, s2, Math.min(low, s2)));
    }
    return best;
  };
  return visit(run.nodeId, 0, run.w, run.res.snacks, Infinity);
}

describe('aceMargin', () => {
  it('equals a hand calculation on three layers', () => {
    const map = threeLayers();
    const gains = [0.4, 0.2, 0.9];
    const { margin, bestRoute } = api.aceMargin(ship(0.3, 2), map, 0, (id) => gains[id]!, B);
    // Home: w 0.3 → 0.7. Node 2: w 0.7 → 1.6. The last leg is the low point.
    const afterHome = 2 + 0.7 - transit(0.3) - 0.5 / sinh(0.7);
    const afterNode2 = afterHome + 0.7 - transit(0.7) - 1 / sinh(1.6);
    expect(margin).toBeCloseTo(Math.min(afterHome, afterNode2), 12);
    expect(margin).toBeCloseTo(1.964, 3);
    expect(bestRoute).toEqual([0, 2, 3]);
  });

  it('falls back to the ace factor, par gain and boost factor of a node', () => {
    const map = threeLayers();
    // Without a posted limit, so that the gains themselves decide.
    const free = { ...B, par: { ...B.par, leadCap: 9 } };
    map.nodes[2]!.boostFactor = 2;
    const estimated = api.aceMargin(ship(0.3, 2), map, 0, none, free);
    const known = api.aceMargin(ship(0.3, 2), map, 0, (id) => [0.8, 0.8, 1.6][id]!, free);
    expect(estimated.margin).toBeCloseTo(known.margin, 12);
    expect(estimated.bestRoute).toEqual([0, 2, 3]);
  });

  it('starts from any node and changes nothing', () => {
    const map = threeLayers();
    const run = ship(0.7, 3);
    const before = structuredClone(run);
    const { margin, bestRoute } = api.aceMargin(run, map, 1, () => 0.5, B);
    expect(margin).toBeCloseTo(3.7 - transit(0.7) - 1 / sinh(1.2), 12);
    expect(bestRoute).toEqual([1, 3]);
    expect(run).toEqual(before);
  });

  it('caps income at the pantry size and rapidity at the posted limit', () => {
    // Node 1 is in layer 1, so the limit is par at layer 2 (1.3) plus 0.6.
    const { margin } = api.aceMargin(ship(0.3, 8), threeLayers(), 1, () => 99, B);
    expect(margin).toBeCloseTo(8 - transit(0.3) - 1 / sinh(1.9), 12);
    // The limit binds in every system: home allows 0.8 + 0.6.
    const both = api.aceMargin(ship(0.3, 2), threeLayers(), 0, () => 99, B).margin;
    const afterHome = 2.7 - transit(0.3) - 0.5 / sinh(1.4);
    const afterNode = afterHome + 0.7 - transit(1.4) - 1 / sinh(1.9);
    expect(both).toBeCloseTo(Math.min(afterHome, afterNode), 12);
    expect(both).toBeLessThan(2.7 - transit(0.3) - 0.5 / sinh(B.run.maxW));
  });

  it('answers with the current snacks at the finale and -Infinity on a dead end', () => {
    const map = threeLayers();
    expect(api.aceMargin(ship(3, 1.5), map, 3, none, B)).toEqual({ margin: 1.5, bestRoute: [3] });
    map.edges = map.edges.filter((e) => e.from === 0);
    expect(api.aceMargin(ship(1, 5), map, 0, none, B)).toEqual({
      margin: Number.NEGATIVE_INFINITY,
      bestRoute: [],
    });
  });

  it('takes off a tow the crew still owes', () => {
    const map = makeMap(12, 3);
    const run = ship(0.3, 4);
    const owing = Object.assign(ship(0.3, 4), { exitBearing: -2 });
    const paid = ship(0.3, 4 - B.hunger.towRations);
    const margin = (r: RunState) => api.aceMargin(r, map, 0, none, B).margin;
    expect(margin(owing)).toBeCloseTo(margin(paid), 12);
    expect(margin(owing)).toBeLessThan(margin(run));
    expect(margin(Object.assign(run, { exitBearing: B.run.maxExitBearing }))).toBeGreaterThan(
      margin(owing),
    );
  });

  it('finds the same margin as trying every route', () => {
    const rng = makeRng(11);
    for (let i = 0; i < 60; i++) {
      const map = makeMap(8, 3);
      for (const e of map.edges) e.legLy *= rng.range(0.7, 1.3);
      const gains = map.nodes.map(() => rng.range(0, 0.9));
      const run = ship(0.3, rng.range(1, 8));
      const { margin } = api.aceMargin(run, map, 0, (id) => gains[id]!, B);
      expect(margin).toBeCloseTo(bruteForce(run, map, gains), 12);
    }
  });

  it('is comfortable at the start of a full run on every difficulty', () => {
    for (const difficulty of ['appetizer', 'main', 'spicy'] as const) {
      const run = api.createRun(config({ difficulty }), B);
      const { margin } = api.aceMargin(run, makeMap(12, 3), 0, none, B);
      expect(api.lifelineNeeded(margin, B)).toBe(false);
    }
  });
});

describe('closedNodes', () => {
  /** Home, three candidates (1, 2, 3), three more, the finale. Tau* 1,000 years, every leg 1,000 ly. */
  function threeRoutes(): GalaxyMap {
    const map = makeMap(4, 3);
    map.tauStarYears = 1000;
    for (const e of map.edges) e.legLy = 1000;
    return map;
  }
  const gains = (id: number) => (id === 2 ? 0.1 : 0.9);

  it('closes the one doomed route of three', () => {
    // At w = 1 the first leg costs 0.851 and leaves 0.149. With 0.7 found and 0.052 eaten, 0.797 is left.
    // Onward costs 0.749 at w 1.1 and 0.306 at w 1.9, so 0.06 less at the start dooms node 2 alone.
    const map = threeRoutes();
    expect(api.closedNodes(ship(1, 1), map, gains, B)).toEqual([]);
    expect(api.closedNodes(ship(1, 0.94), map, gains, B)).toEqual([2]);
    const left = 0.94 - 1 / sinh(1) + 0.7 - transit(1);
    expect(left - 1 / sinh(1.1)).toBeLessThan(0);
    expect(left - 1 / sinh(1.9)).toBeGreaterThan(0);
  });

  it('takes off a tow the crew still owes', () => {
    const run = ship(1, 0.94 + B.hunger.towRations);
    expect(api.closedNodes(run, threeRoutes(), gains, B)).toEqual([]);
    run.exitBearing = 2;
    expect(api.closedNodes(run, threeRoutes(), gains, B)).toEqual([2]);
  });

  it('does not count on speed above the posted limit', () => {
    // Leaving node 2 is affordable at w 1.9, but par at layer 2 is 0.6, so the limit is 1.2.
    const map = threeRoutes();
    map.parW = [0.3, 0.45, 0.6, 0.75];
    for (const e of map.edges) if (e.from === 1 || e.from === 3) e.legLy = 100;
    const left = 0.94 - 1 / sinh(1) + 0.7 - transit(1);
    expect(left - 1.25 / sinh(1.2)).toBeLessThan(0);
    expect(left - 1.25 / sinh(1.9)).toBeGreaterThan(0);
    for (const e of map.edges) if (e.from === 2) e.legLy = 1250;
    expect(api.closedNodes(ship(1, 0.94), map, () => 0.9, B)).toEqual([2]);
  });

  it('looks at the cheapest leg onward', () => {
    const map = threeRoutes();
    map.edges.find((e) => e.from === 2)!.legLy = 500;
    expect(api.closedNodes(ship(1, 0.94), map, gains, B)).toEqual([]);
  });

  it('closes a route whose first leg already starves the crew', () => {
    const map = threeRoutes();
    map.edges.find((e) => e.to === 3)!.legLy = 5000;
    expect(api.closedNodes(ship(1, 2), map, () => 0.9, B)).toEqual([3]);
  });

  it('never closes a kiosk or the finale', () => {
    const map = threeRoutes();
    map.nodes[2]!.archetype = 'outpost';
    expect(api.closedNodes(ship(1, 0.5), map, gains, B)).toEqual([1, 3]);
    const last = Object.assign(ship(1, 0.1), { nodeId: 4, layer: 2 });
    expect(api.closedNodes(last, map, gains, B)).toEqual([]);
  });

  it('keeps the lifeline open for a slow, hungry crew on Extra Spicy', () => {
    const run = api.createRun(config({ difficulty: 'spicy' }), B);
    Object.assign(run, { w: B.run.minW });
    run.res.snacks = 0.2;
    const map = makeMap(12, 3);
    Object.assign(map.nodes[2]!, { lifeline: true, archetype: 'outpost' });
    expect(api.closedNodes(run, map, none, B)).toEqual([1, 3]);
    // A lifeline that works by speed is open as well.
    map.nodes[2]!.archetype = 'pulsar';
    expect(api.closedNodes(run, map, none, B)).toEqual([1, 3]);
  });

  it('leaves the map open when every route is doomed', () => {
    expect(api.closedNodes(ship(1, 0.5), threeRoutes(), gains, B)).toEqual([]);
  });

  it('agrees with the ace margin: a route it calls survivable is open', () => {
    const rng = makeRng(5);
    let closedSeen = 0;
    for (let i = 0; i < 300; i++) {
      const map = makeMap(8, 3);
      for (const e of map.edges) e.legLy *= rng.range(0.7, 1.3);
      const known = map.nodes.map(() => rng.range(0, 0.6));
      const run = ship(rng.range(0.3, 0.6), rng.range(0.5, 4));
      const closed = api.closedNodes(run, map, (id) => known[id]!, B);
      closedSeen += closed.length;
      for (const id of map.layers[1]!) {
        const leg = map.edges.find((e) => e.from === 0 && e.to === id)!;
        const cost = api.legRations(leg.legLy, run.w, map.tauStarYears, 1);
        const there = ship(run.w, run.res.snacks - cost);
        if (there.res.snacks <= 0) continue;
        const { margin } = api.aceMargin(there, map, id, (n) => known[n]!, B);
        if (margin > 0) expect(closed).not.toContain(id);
      }
    }
    expect(closedSeen).toBeGreaterThan(20);
  });
});

describe('lifelineNeeded', () => {
  it('flips at the configured margin', () => {
    expect(api.lifelineNeeded(0.5, B)).toBe(false);
    expect(api.lifelineNeeded(0.4999, B)).toBe(true);
    expect(api.lifelineNeeded(Number.NEGATIVE_INFINITY, B)).toBe(true);
  });
});
