import { describe, expect, it } from 'vitest';
import type { ArchetypeId, GalaxyMap, RegionId } from '@/contracts/galaxy';
import { cosh, sinh } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import { BEFORE_PLAYTEST as B } from '@/sim/before-playtest';
import { handMap, runAt, runConfig } from './fixtures';
import { applyLifeline, generateMap, outEdges } from './index';
import { type AceGainOf, aceMargin, estimatedAceGain, flyStage, legRations } from './run-math';

const REGIONS: RegionId[] = [
  ...(['localArm', 'localArm', 'localArm', 'sagittariusArm', 'sagittariusArm'] as const),
  ...(['scutumArm', 'scutumArm', 'normaArm', 'bulge', 'cmz', 'nuclearCluster', 'sgrA'] as const),
];
const quietRow: ArchetypeId[] = ['sunlike', 'brownDwarf', 'redDwarf'];
const quietMap = (): GalaxyMap =>
  handMap([['sunlike'], ...Array.from({ length: 10 }, () => quietRow), ['sgrA']], REGIONS);
const unknown: AceGainOf = () => null;
const LIMIT = B.par.lifelineMargin;

/** Margin right after a lifeline is in place, for a ship that has finished its current system. */
function marginThrough(
  map: GalaxyMap,
  from: number,
  to: number,
  w: number,
  snacks: number,
): number {
  const edge = outEdges(map, from).find((e) => e.to === to)!;
  const left = snacks - legRations(edge.legLy, w, map.tauStarYears, 1);
  const ship = { w, res: { snacks: left }, stats: B.ship };
  return Math.min(left, aceMargin(ship, map, to, unknown, B).margin);
}

describe('aceMargin adapter', () => {
  it('matches a hand calculation at the last two stages', () => {
    const map = handMap(
      [['sunlike'], ...Array.from({ length: 10 }, (): ArchetypeId[] => ['sunlike']), ['sgrA']],
      REGIONS,
    );
    const gain = (1.6 * (3.0 - 0.3)) / 11;
    const [w0, w1, w2] = [2, 2 + gain, 2 + 2 * gain];
    const transit = (w: number): number => (0.002 * 60) / cosh(w);
    const afterFirst = 3 + 0.7 - transit(w0) - 590 / (map.tauStarYears * sinh(w1));
    const afterSecond = afterFirst + 0.7 - transit(w1) - 10 / (map.tauStarYears * sinh(w2));
    const ship = { w: w0, res: { snacks: 3 }, stats: B.ship };
    const { margin, bestRoute } = aceMargin(ship, map, 9, unknown, B);
    expect(margin).toBeCloseTo(Math.min(afterFirst, afterSecond), 9);
    expect(bestRoute).toEqual([9, 10, 11]);
  });

  it('finds the same margin as trying every route', () => {
    const rng = makeRng(5);
    for (let seed = 0; seed < 20; seed++) {
      const map = generateMap(runConfig(seed, 'snack'), B);
      const ship = { w: rng.range(0.3, 1), snacks: rng.range(1, 6) };
      const walk = (id: number, w: number, snacks: number, low: number): number => {
        const node = map.nodes[id]!;
        const gain = estimatedAceGain(map, node.layer, node.boostFactor, B);
        const after = flyStage({ w, snacks }, gain, B.ship, B);
        const ways = outEdges(map, id).map((e) => {
          const left = after.snacks - legRations(e.legLy, after.w, map.tauStarYears, 1);
          return walk(e.to, after.w, left, Math.min(low, left));
        });
        return ways.length > 0 ? Math.max(...ways) : low;
      };
      const brute = walk(0, ship.w, ship.snacks, Number.POSITIVE_INFINITY);
      const state = { w: ship.w, res: { snacks: ship.snacks }, stats: B.ship };
      expect(aceMargin(state, map, 0, unknown, B).margin).toBeCloseTo(brute, 9);
    }
  });
});

describe('applyLifeline', () => {
  it('leaves a healthy run alone', () => {
    const map = quietMap();
    const before = structuredClone(map);
    const run = runAt(map, 0, { w: 0.3, snacks: 5, flown: false });
    expect(applyLifeline(map, run, B, unknown)).toEqual({
      changed: false,
      nodeId: null,
      kind: null,
      rations: 0,
    });
    expect(map).toEqual(before);
  });

  it('does nothing while hunger is off, even with an empty pantry', () => {
    const map = quietMap();
    const before = structuredClone(map);
    const ship = { w: 0.3, snacks: 0, flown: true };
    expect(
      applyLifeline(map, runAt(map, 3, { ...ship, hungerMul: 0 }), B, unknown).nodeId,
    ).toBeNull();
    expect(map).toEqual(before);
    expect(applyLifeline(map, runAt(map, 3, ship), B, unknown).nodeId).not.toBeNull();
  });

  it('never touches a fresh map, on any difficulty', () => {
    for (let seed = 0; seed < 200; seed++) {
      const map = generateMap(runConfig(seed, seed % 2 ? 'snack' : 'full'), B);
      for (const { hungerMul, startSnacksBonus } of Object.values(B.difficulty)) {
        const snacks = B.run.start.snacks + startSnacksBonus;
        const run = runAt(map, 0, { w: B.run.startW, snacks, hungerMul, flown: false });
        expect(applyLifeline(map, run, B, unknown).nodeId).toBeNull();
      }
    }
  });

  it('boost case: raises the weakest candidate just enough', () => {
    const map = quietMap();
    const before = structuredClone(map);
    // Layer 4, well behind the par rapidity of 1.28.
    const [from, weakest] = [map.layers[4]![0]!, map.layers[5]![1]!];
    const ship = { w: 0.95, snacks: 3.6, flown: true };
    const result = applyLifeline(map, runAt(map, from, ship), B, unknown);
    expect(result).toEqual({ changed: true, nodeId: weakest, kind: 'boost', rations: 0 });

    const node = map.nodes[weakest]!;
    expect(node.archetype).toBe('pulsar');
    expect(node.lifeline).toBe(true);
    expect(node.boostFactor).toBeGreaterThanOrEqual(1.6);
    expect(node.boostFactor).toBeLessThanOrEqual(3);
    expect(marginThrough(map, from, weakest, ship.w, ship.snacks)).toBeGreaterThanOrEqual(LIMIT);
    if (node.boostFactor > 1.6) {
      const weaker = structuredClone(map);
      weaker.nodes[weakest]!.boostFactor -= 0.05;
      expect(marginThrough(weaker, from, weakest, ship.w, ship.snacks)).toBeLessThan(LIMIT);
    }
    expect(map.nodes.filter((n) => n.id !== weakest)).toEqual(
      before.nodes.filter((n) => n.id !== weakest),
    );
    expect(map.edges).toEqual(before.edges);
  });

  it('rations case: a kiosk when speed cannot fix it in time', () => {
    const map = quietMap();
    const [from, weakest] = [map.layers[4]![0]!, map.layers[5]![1]!];
    const ship = { w: 1.2, snacks: 1.5, flown: true };
    const result = applyLifeline(map, runAt(map, from, ship), B, unknown);
    expect(result).toMatchObject({ changed: true, nodeId: weakest, kind: 'rations' });
    expect(result.rations).toBeGreaterThan(0);
    const node = map.nodes[weakest]!;
    expect(node).toMatchObject({ archetype: 'outpost', boostFactor: 0, lifeline: true });
    expect(node.preview).toEqual({ boost: 1, risk: 1, loot: [] });

    const leg = legRations(outEdges(map, from)[0]!.legLy, ship.w, map.tauStarYears, 1);
    // Sized for a kiosk without a single snack pickup.
    const marginWith = (rations: number): number => {
      const snacks = ship.snacks - leg + rations - B.par.parSnackIncome;
      const docked = { w: ship.w, res: { snacks }, stats: B.ship };
      return aceMargin(docked, map, weakest, unknown, B).margin;
    };
    expect(marginWith(result.rations)).toBeGreaterThanOrEqual(LIMIT);
    expect(marginWith(result.rations - 0.25)).toBeLessThan(LIMIT);
  });

  it('is idempotent in both cases, also with outdated certificates', () => {
    for (const ship of [
      { w: 0.95, snacks: 3.6, flown: true },
      { w: 1.2, snacks: 1.5, flown: true },
    ]) {
      for (const gainOf of [unknown, () => 0.2]) {
        const map = quietMap();
        const run = runAt(map, map.layers[4]![0]!, ship);
        const first = applyLifeline(map, run, B, gainOf);
        const after = structuredClone(map);
        const second = applyLifeline(map, run, B, gainOf);
        expect(first.changed).toBe(true);
        expect(second.changed).toBe(false);
        // Null when the first call has already restored the margin.
        if (second.nodeId !== null) expect(second).toEqual({ ...first, changed: false });
        expect(map).toEqual(after);
      }
    }
  });

  it('strengthens the lifeline already there when things get worse', () => {
    const map = quietMap();
    const from = map.layers[4]![0]!;
    const run = runAt(map, from, { w: 0.95, snacks: 3.6, flown: true });
    const first = applyLifeline(map, run, B, unknown);
    run.res.snacks = 1.9;
    const second = applyLifeline(map, run, B, unknown);
    expect(second).toMatchObject({ changed: true, nodeId: first.nodeId, kind: 'rations' });
    expect(map.nodes.filter((n) => n.lifeline)).toHaveLength(1);
  });

  it('gives the best it can when no single lifeline lasts the whole trip', () => {
    const map = quietMap();
    const from = map.layers[7]![0]!;
    const weakest = map.layers[8]![1]!;
    // Crawling at w = 0.7 where par is 2.02: a full pantry at a kiosk would not last the next leg.
    const run = runAt(map, from, { w: 0.7, snacks: 7.9, flown: true });
    const result = applyLifeline(map, run, B, unknown);
    expect(result).toMatchObject({ nodeId: weakest, kind: 'boost', rations: 0 });
    expect(map.nodes[weakest]).toMatchObject({ archetype: 'binaryBlackHole', boostFactor: 3 });
  });

  it('falls back to a kiosk when even the boost leaves the route closed', () => {
    const map = quietMap();
    // The ship arrives with 0.4 rations. After a full boost the next leg would still cost 2.1.
    const run = runAt(map, map.layers[7]![0]!, { w: 0.6, snacks: 7.9, flown: true });
    const result = applyLifeline(map, run, B, unknown);
    expect(result).toMatchObject({ nodeId: map.layers[8]![1]!, kind: 'rations' });
    expect(map.nodes[result.nodeId!]!.archetype).toBe('outpost');
  });

  it('stocks an ordinary kiosk when that is the only way on', () => {
    const rows = Array.from({ length: 10 }, (_, i): ArchetypeId[] =>
      i === 4 ? ['outpost'] : quietRow,
    );
    const map = handMap([['sunlike'], ...rows, ['sgrA']], REGIONS);
    const kiosk = map.layers[5]![0]!;
    for (const snacks of [1.5, 7.9]) {
      const run = runAt(map, map.layers[4]![0]!, { w: 0.5, snacks, flown: true });
      const result = applyLifeline(map, run, B, unknown);
      expect(result).toMatchObject({ nodeId: kiosk, kind: 'rations' });
      expect(result.rations).toBeGreaterThan(0);
    }
  });

  it('uses the booster of the region', () => {
    for (const [layer, archetype] of [
      [2, 'binary'],
      [5, 'pulsar'],
      [7, 'binaryBlackHole'],
    ] as const) {
      const map = quietMap();
      const from = map.layers[layer - 1]![0]!;
      // Look for a state that calls for a boost rather than a kiosk.
      const boosted = Array.from({ length: 80 }, (_, i) => 7.9 - i * 0.1).some((snacks) => {
        const w = map.parW[layer - 1]! * 0.7;
        const run = runAt(map, from, { w, snacks, flown: true });
        return applyLifeline(map, run, B, unknown).kind === 'boost';
      });
      expect(boosted).toBe(true);
      expect(map.nodes.find((n) => n.lifeline)!.archetype).toBe(archetype);
    }
  });

  it('counts the gain of the current system only while it is still to be flown', () => {
    const ship = { w: 0.95, snacks: 3.6 };
    const pending = quietMap();
    const from = pending.layers[4]![0]!;
    const before = applyLifeline(
      pending,
      runAt(pending, from, { ...ship, flown: false }),
      B,
      unknown,
    );
    expect(before.nodeId).toBeNull();
  });

  it('takes off a tow the crew already owes, once the system is flown', () => {
    const outcome = (snacks: number, exitBearing: number, flown: boolean) => {
      const map = quietMap();
      const run = runAt(map, map.layers[4]![0]!, { w: 1.2, snacks, hungerMul: 1.2, flown });
      run.exitBearing = exitBearing;
      return { result: applyLifeline(map, run, B, unknown), map };
    };
    const { towRations } = B.hunger;
    const bad = B.run.maxExitBearing + 0.01;
    const towed = outcome(3, bad, true);
    expect(towed).toEqual(outcome(3 - towRations * 1.2, 0, true));
    expect(outcome(3, -bad, true)).toEqual(towed);
    expect(towed).not.toEqual(outcome(3, B.run.maxExitBearing, true));
    // Before the Transit, exitBearing is left over from the system before.
    expect(outcome(1.6, bad, false)).toEqual(outcome(1.6, 0, false));
  });

  it('has nothing to convert when only Sgr A* is left', () => {
    const map = quietMap();
    const run = runAt(map, map.layers[10]![0]!, { w: 0.3, snacks: 0.1, flown: true });
    expect(applyLifeline(map, run, B, unknown).nodeId).toBeNull();
  });
});

it('never helps while hunger is off, even with an empty pantry', () => {
  const map = quietMap();
  const run = runAt(map, 0, { w: 0.3, snacks: 0, hungerMul: 0, flown: true });
  expect(applyLifeline(map, run, B, unknown)).toMatchObject({ changed: false });
});
