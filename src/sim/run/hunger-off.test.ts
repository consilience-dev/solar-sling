/** The rules after the first playtest: nothing runs out, and food repairs the hull. */
import { describe, expect, it } from 'vitest';
import type { BalanceConfig } from '@/contracts/balance';
import type { Resources, RunState } from '@/contracts/run';
import { makeRng } from '@/core/prng';
import * as api from './index';
import {
  config,
  cruiseResult,
  FED,
  makeMap,
  makeSpec,
  nothing,
  transitResult,
} from './test-fixtures';

const map = makeMap(12, 3, FED);

function start(res: Partial<Resources> = {}, balance: BalanceConfig = FED): RunState {
  const run = api.createRun(config(), balance);
  Object.assign(run.res, res);
  return run;
}
function finish(
  run: RunState,
  over = {},
  archetype: 'sunlike' | 'outpost' = 'sunlike',
  balance = FED,
) {
  const spec = makeSpec(run.nodeId, archetype);
  return api.applyTransitResult(run, map, spec, transitResult(run, over), 0, balance);
}
function inCruise(res: Partial<Resources> = {}, exitBearing = 0): RunState {
  const run = start(res);
  finish(run, { exitBearing });
  api.acceptCard(run, null, FED);
  api.chooseDestination(run, map, 1);
  api.beginCruise(run, map, FED);
  return run;
}

describe('hunger off', () => {
  it('starts with two snacks on every difficulty, and only the hull differs', () => {
    const hulls = (['appetizer', 'main', 'spicy'] as const).map((difficulty) => {
      const run = api.createRun(config({ difficulty }), FED);
      expect(run.res.snacks).toBe(2);
      return run.res.hull;
    });
    expect(hulls).toEqual([5, 4, 3]);
  });

  it('never starves: not in a system, not on a leg, not on a tow', () => {
    const run = inCruise({ snacks: 0 }, 3);
    expect(run).toMatchObject({ status: 'active', phase: 'cruise' });
    api.applyCruiseResult(run, map, cruiseResult(run), FED);
    expect(run).toMatchObject({ status: 'active', phase: 'transit' });
    finish(run);
    expect(run).toMatchObject({ status: 'active', phase: 'upgrade' });
    expect(run.res.snacks).toBe(0);
  });

  it('keeps the ship clock running without rations to count', () => {
    const run = start();
    finish(run, { properSeconds: 50, systemSeconds: 60 });
    expect(run.shipYears).toBeCloseTo(50 * 0.002 * map.tauStarYears, 9);
    expect(run.galaxyYears).toBeCloseTo(60 * 0.002 * map.tauStarYears, 9);
  });

  it('never fires the rescue rules', () => {
    const run = Object.assign(start({ snacks: 0 }), { w: FED.run.minW, exitBearing: 3 });
    const { margin, bestRoute } = api.aceMargin(run, map, 0, () => 0, FED);
    expect(api.lifelineNeeded(margin, FED)).toBe(false);
    expect(bestRoute).toHaveLength(12);
    expect(
      api.lifelineNeeded(api.aceMargin(run, map, map.layers[11]![0]!, () => 0, FED).margin, FED),
    ).toBe(false);
    expect(api.closedNodes(run, map, () => 0, FED)).toEqual([]);
    finish(run, { outcome: 'docked' }, 'outpost');
    expect(run.res.snacks).toBe(0);
  });

  it('does not sell goods that only help against hunger', () => {
    for (let seed = 0; seed < 300; seed++) {
      const run = start({ scrap: 500, exotic: 5 });
      finish(run);
      const { cards } = api.makeOffer(run, makeSpec(0), makeRng(seed), FED);
      for (const c of cards) expect(['hydroponics', 'leftovers']).not.toContain(c.id);
    }
  });

  it('stocks no rations in the shop', () => {
    const run = start({ snacks: 1 });
    finish(run, { outcome: 'docked' }, 'outpost');
    const supplies = run.offer!.cards.filter((c) => c.kind === 'supply').map((c) => c.id);
    expect(supplies).toEqual(['repair', 'refuel']);
  });

  it('hands the sims the hunger rule of the difficulty and the redline of the layer', () => {
    const mixed = structuredClone(FED);
    mixed.difficulty.spicy.starve = 'hull';
    const before = structuredClone(mixed);
    const run = api.createRun(config({ difficulty: 'spicy' }), mixed);
    const stage = (layer: number) => api.stageBalance(Object.assign(run, { layer }), map, mixed);
    expect(stage(3)).toEqual({
      ...mixed,
      hunger: { ...mixed.hunger, starveMode: 'hull' },
      run: { ...mixed.run, maxW: map.parW[4]! + mixed.par.leadCap },
    });
    expect(stage(11).run.maxW).toBe(mixed.run.maxW);
    expect(api.stageBalance(start(), map, mixed).hunger.starveMode).toBe('off');
    expect(mixed).toEqual(before);
  });
});

describe('food heals', () => {
  it.each([
    // hull and snacks before, then after
    [2, 1, 3, 0],
    [1, 2.5, 3, 0.5],
    [3, 5, 4, 4],
    [4, 5, 4, 5],
    [1, 0.9, 1, 0.9],
  ])('hull %d with %d snacks becomes hull %d with %d', (hull, snacks, hullAfter, snacksAfter) => {
    const stage = start();
    finish(stage, { res: { ...stage.res, hull, snacks } });
    expect(stage.res).toMatchObject({ hull: hullAfter, snacks: snacksAfter });
    const leg = inCruise();
    api.applyCruiseResult(leg, map, cruiseResult(leg, { res: { ...leg.res, hull, snacks } }), FED);
    expect(leg.res).toMatchObject({ hull: hullAfter, snacks: snacksAfter });
  });

  it('counts the extra helping of gourmet first', () => {
    const run = start();
    run.perks.push('gourmet');
    const res = { ...run.res, hull: 2, snacks: 1.8 };
    finish(run, { res, collected: { ...nothing(), snacks: 0.8 } });
    expect(run.res.hull).toBe(4);
    expect(run.res.snacks).toBeCloseTo(0, 12);
  });

  it('heals more per meal with the heal2 modifier, never past full', () => {
    const run = start();
    run.stats.mods = { heal2: 1 };
    finish(run, { res: { ...run.res, hull: 1, snacks: 5 } });
    expect(run.res).toMatchObject({ hull: 4, snacks: 3 });
  });

  it('does not bring back a wreck', () => {
    const run = start();
    finish(run, { outcome: 'destroyed', res: { ...run.res, hull: 0, snacks: 5 } });
    expect(run).toMatchObject({ status: 'destroyed', phase: 'ended' });
    expect(run.res.hull).toBe(0);
  });

  it('can be switched off', () => {
    const balance = { ...FED, hunger: { ...FED.hunger, snackHeal: 0 } };
    const run = start({}, balance);
    finish(run, { res: { ...run.res, hull: 1, snacks: 5 } }, 'sunlike', balance);
    expect(run.res).toMatchObject({ hull: 1, snacks: 5 });
  });
});

describe('the hull rule for an empty pantry', () => {
  const balance = structuredClone(FED);
  Object.assign(balance.difficulty.main, { hungerMul: 1, starve: 'hull' });
  balance.hunger.snackHeal = 0;

  it('costs one pip and refills the pantry', () => {
    const run = start({}, balance);
    finish(run, { res: { ...run.res, snacks: 0 } }, 'sunlike', balance);
    expect(run).toMatchObject({ status: 'active', phase: 'upgrade' });
    expect(run.res).toMatchObject({ hull: 3, snacks: 2 });
  });

  it('ends the run on the last pip', () => {
    const run = start({}, balance);
    finish(run, { res: { ...run.res, hull: 1, snacks: 0 } }, 'sunlike', balance);
    expect(run).toMatchObject({ status: 'destroyed', phase: 'ended' });
  });
});

describe('flying past the diner', () => {
  it('costs one pip but never the last, keeps the pickups, and brings no repairs, tips or points', () => {
    const run = Object.assign(start(), { phase: 'finale', nodeId: map.layers[11]![0]!, layer: 11 });
    run.perks.push('tipJar');
    for (const hull of [3, 2, 1, 1]) {
      finish(run, { res: { ...run.res, snacks: 6, fuel: 40 }, pickupCount: 9, perfects: 5 });
      expect(run).toMatchObject({ phase: 'finale', status: 'active', score: 0 });
      expect(run.res).toMatchObject({ hull, snacks: 6, fuel: 40, scrap: 0 });
    }
  });
});

describe('the tow truck of the diner', () => {
  /** A ship on its last pip, with enough stars for the best table, after some missed passes. */
  const afterPasses = (missed: number) => {
    const finale = { phase: 'finale', nodeId: map.layers[11]![0]!, layer: 11, stars: 99 };
    const run = Object.assign(start({ hull: 1 }), finale);
    for (let i = 0; i < missed; i++) finish(run, { pickupCount: 9, perfects: 5 });
    return run;
  };

  it('waits for the fifth missed pass', () => {
    expect(afterPasses(4)).toMatchObject({ phase: 'finale', status: 'active', res: { hull: 1 } });
  });

  it('then brings the ship in: a win without new stars, at the counter', () => {
    const run = afterPasses(5);
    expect(run).toMatchObject({ phase: 'ended', status: 'won', stars: 99, res: { hull: 1 } });
    // Seated as a winner, but not paid for a pass that missed.
    expect(run.score).toBeCloseTo(FED.score.winBonus + FED.score.perRationLeft * run.res.snacks, 9);
    expect(api.wasTowedIn(run, map)).toBe(true);
    expect(api.tableFor(run, map, FED).table).toBe('counter');
  });

  it('is not needed by a ship that docks on the fifth pass', () => {
    const run = afterPasses(4);
    finish(run, { outcome: 'docked' });
    expect(run).toMatchObject({ status: 'won' });
    expect(run.stars).toBeGreaterThan(99);
    expect(api.wasTowedIn(run, map)).toBe(false);
    expect(api.tableFor(run, map, FED).table).toBe('chef');
  });

  it('does not come for a ship the black hole has taken', () => {
    const run = afterPasses(4);
    finish(run, { outcome: 'swallowed' });
    expect(run.status).toBe('swallowed');
    expect(api.wasTowedIn(run, map)).toBe(false);
  });
});

describe('a tow from a bad exit bearing', () => {
  it('costs a hull pip when the leg starts', () => {
    expect(inCruise({}, 3).res.hull).toBe(3);
    expect(inCruise({}, 1).res.hull).toBe(4);
    expect(inCruise({ hull: 1, snacks: 0 }, 3)).toMatchObject({
      status: 'active',
      res: { hull: 1 },
    });
  });
});
