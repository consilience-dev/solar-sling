import { describe, expect, it } from 'vitest';
import type { ArchetypeId } from '@/contracts/galaxy';
import type { RunState } from '@/contracts/run';
import type { TransitResult } from '@/contracts/transit';
import * as api from './index';
import { starsOnOffer } from './medals';
import {
  config,
  cruiseResult,
  FED,
  makeMap,
  makeSpec,
  nothing,
  transitResult,
} from './test-fixtures';

const map = makeMap(12, 1, FED);
const DW_PAR = map.parW[1]! - map.parW[0]!;

function finish(
  run: RunState,
  over: Partial<TransitResult> = {},
  archetype: ArchetypeId = 'sunlike',
) {
  const spec = makeSpec(run.nodeId, archetype);
  return api.applyTransitResult(run, map, spec, transitResult(run, over), 0, FED);
}
/** Leaves the current system and flies to the next one. */
function flyOn(run: RunState, over: Parameters<typeof cruiseResult>[1] = {}): void {
  api.acceptCard(run, null, FED);
  api.chooseDestination(run, map, run.nodeId + 1);
  api.beginCruise(run, map, FED);
  api.applyCruiseResult(run, map, cruiseResult(run, over), FED);
}
const atFinale = (over: Partial<RunState> = {}): RunState =>
  Object.assign(
    api.createRun(config(), FED),
    { phase: 'finale', nodeId: 11, layer: 11, w: 3 },
    over,
  );

describe('medalFor', () => {
  it('turns at the lines of the balance, measured in shares of par', () => {
    const { bronze, silver, gold } = FED.medals;
    const medal = (ratio: number) => api.medalFor(ratio * 0.5, 0.25, 2, FED);
    const around = [bronze, silver, gold].flatMap((line) => [line - 0.01, line + 0.01]);
    expect([0, ...around, 9].map(medal)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(api.medalFor(bronze, 1, 1, FED)).toBe(1);
  });

  it('gives nothing where there is no par to measure against', () => {
    expect(api.medalFor(1, 0, 1, FED)).toBe(0);
    expect(api.medalFor(1, 0.2, 0, FED)).toBe(0);
  });
});

describe('medals in a run', () => {
  it.each([
    [0.4, 0, 0, 0],
    [0.6, 1, 10, 0],
    [1.1, 2, 25, 0],
    [1.7, 3, 45, 1],
  ] as const)(
    '%d times par gives medal %d, %d scrap and %d exotic',
    (ratio, medal, scrap, exotic) => {
      const run = api.createRun(config(), FED);
      const stage = finish(run, { dwEarned: ratio * DW_PAR });
      expect(stage.medal).toBe(medal);
      expect(run.stars).toBe(medal);
      expect(run.res).toMatchObject({ scrap, exotic });
    },
  );

  it('measures against what the system has to offer', () => {
    const rich = structuredClone(map);
    rich.nodes[0]!.boostFactor = 2;
    const run = api.createRun(config(), FED);
    const result = transitResult(run, { dwEarned: 1.1 * DW_PAR });
    expect(api.applyTransitResult(run, rich, makeSpec(0), result, 0, FED).medal).toBe(1);
  });

  it.each([
    // medal ratio, boost factor, then scrap and exotic: only gold pays exotic, and never more than one
    [1.7, 1.5, 68, 1],
    [1.7, 2, 90, 1],
    [1.1, 2.5, 63, 0],
    [0.6, 2.5, 25, 0],
    [1.1, 0.5, 13, 0],
  ])('%d times par at boost %d pays %d scrap and %d exotic', (ratio, boost, scrap, exotic) => {
    const rich = structuredClone(map);
    rich.nodes[0]!.boostFactor = boost;
    const run = api.createRun(config(), FED);
    const result = transitResult(run, { dwEarned: ratio * boost * DW_PAR });
    api.applyTransitResult(run, rich, makeSpec(0), result, 0, FED);
    expect(run.res).toMatchObject({ scrap, exotic });
  });

  it('is forfeited by leaving on a bearing that needs a tow', () => {
    const run = api.createRun(config(), FED);
    const stage = finish(run, { dwEarned: 9, exitBearing: FED.run.maxExitBearing + 0.01 });
    expect(stage.medal).toBe(0);
    expect(run).toMatchObject({ stars: 0, res: { scrap: 0, exotic: 0 } });
  });

  it('uses the gain total when a sim does not report the unclamped one', () => {
    expect(finish(api.createRun(config(), FED), { dwGained: 1.1 * DW_PAR }).medal).toBe(2);
  });

  it('gives none to a lost ship or at an outpost', () => {
    const lost = api.createRun(config(), FED);
    expect(finish(lost, { dwEarned: 9, outcome: 'swallowed' }).medal).toBeUndefined();
    expect(lost.stars).toBe(0);
    const shopper = api.createRun(config(), FED);
    expect(finish(shopper, { dwEarned: 9, outcome: 'docked' }, 'outpost').medal).toBeUndefined();
    expect(shopper.res.scrap).toBe(0);
  });
});

describe('flight stars', () => {
  it.each([
    [3, 1, 2],
    [5, 0, 1],
    [2, 1, 1],
    [2, 0, 0],
  ])('%d clean rings and %d exotic matter give %d', (cleanRings, exotic, stars) => {
    const run = api.createRun(config(), FED);
    finish(run);
    flyOn(run, { cleanRings, collected: { ...nothing(), exotic } });
    expect(run.stars).toBe(stars);
  });
});

describe('a tow on arrival', () => {
  it('costs a hull pip, but never the last one', () => {
    const run = api.createRun(config(), FED);
    finish(run);
    flyOn(run, { towed: true, res: { ...run.res, snacks: 0 } });
    expect(run).toMatchObject({ stars: 0, res: { hull: 3 } });
    finish(run);
    flyOn(run, { towed: true, res: { ...run.res, hull: 1 } });
    expect(run).toMatchObject({ status: 'active', res: { hull: 1 } });
  });
});

const LIMIT = FED.medals.finaleParSeconds!;

describe('the finale', () => {
  it.each([
    [3, LIMIT, 3],
    [2.9, LIMIT, 2],
    [3, LIMIT + 1, 2],
    [2, LIMIT + 1, 1],
  ])('arriving at %d and docking after %d s gives %d stars', (w, systemSeconds, stars) => {
    const run = atFinale({ w });
    const stage = finish(run, { outcome: 'docked', systemSeconds, w: 0.2 }, 'sgrA');
    expect(stage.medal).toBe(stars);
    expect(run).toMatchObject({ stars, status: 'won' });
  });

  it('counts the time of every attempt and the speed of the first', () => {
    const dockAfter = (missed: number) => {
      const run = atFinale();
      finish(run, { systemSeconds: missed, w: 1 }, 'sgrA');
      return finish(run, { outcome: 'docked', systemSeconds: 25, w: 0.2 }, 'sgrA').medal;
    };
    expect(dockAfter(LIMIT - 25)).toBe(3);
    expect(dockAfter(LIMIT - 24)).toBe(2);
  });

  it('gives no star for flying past', () => {
    const run = atFinale();
    expect(finish(run, {}, 'sgrA').medal).toBeUndefined();
    expect(run.stars).toBe(0);
  });
});

describe('the table at the diner', () => {
  it('counts 3 stars per system and finale and 2 per leg, less the outposts visited', () => {
    const run = api.createRun(config(), FED);
    expect(starsOnOffer(run, map)).toBe(12 * 3 + 11 * 2);
    finish(run, { outcome: 'docked' }, 'outpost');
    expect(starsOnOffer(run, map)).toBe(11 * 3 + 11 * 2);
  });

  it('seats everyone, and better flying higher', () => {
    const run = api.createRun(config(), FED);
    const table = (stars: number) => api.tableFor(Object.assign(run, { stars }), map, FED).table;
    // 58 stars on offer: a booth from 26.1, the chef's table from 46.4.
    expect([0, 26, 27, 46, 47, 58].map(table)).toEqual([
      'counter',
      'counter',
      'booth',
      'booth',
      'chef',
      'chef',
    ]);
  });

  it('a perfect run collects every star on offer', () => {
    const run = api.createRun(config(), FED);
    while (run.phase !== 'finale') {
      const gain = 1.7 * (map.parW[run.layer + 1]! - map.parW[run.layer]!);
      finish(run, { dwEarned: gain, w: map.parW[run.layer + 1]! });
      flyOn(run, { cleanRings: 3, collected: { ...nothing(), exotic: 1 } });
    }
    finish(run, { outcome: 'docked', systemSeconds: 40 }, 'sgrA');
    expect(api.tableFor(run, map, FED)).toEqual({ table: 'chef', stars: 58, onOffer: 58 });
  });
});
