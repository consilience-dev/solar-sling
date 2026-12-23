import { describe, expect, it } from 'vitest';
import type { RunState } from '@/contracts/run';
import { makeRng } from '@/core/prng';
import * as api from './index';
import { B, config, cruiseResult, makeMap, makeSpec, transitResult } from './test-fixtures';

const map = makeMap();

/** A run standing on the map after the home system, with node 1 chosen. */
function onMap(over: Partial<RunState> = {}): RunState {
  const run = api.createRun(config(), B);
  api.applyTransitResult(run, map, makeSpec(0), transitResult(run), 0, B);
  api.acceptCard(run, null, B);
  api.chooseDestination(run, map, 1);
  return Object.assign(run, over);
}
function atFinale(): RunState {
  return Object.assign(onMap(), { phase: 'finale', nodeId: 11, layer: 11, targetNodeId: -1 });
}

describe('createRun', () => {
  it('starts in the home system with the balance start values', () => {
    const run = api.createRun(config(), B);
    expect(run).toMatchObject({ phase: 'transit', status: 'active', layer: 0, nodeId: 0, w: 0.3 });
    expect(run.res).toEqual(B.run.start);
    expect(run.res).not.toBe(B.run.start);
    expect(api.laneChoiceAllowed(run)).toBe(true);
  });

  it('measures the distance from where the run starts', () => {
    expect(api.createRun(config(), B).distanceLy).toBe(26700);
    const snack = api.createRun(config({ length: 'snack' }), B).distanceLy;
    expect(snack / 1000).toBeCloseTo(22, 1);
  });

  it('applies the difficulty bonuses', () => {
    const easy = api.createRun(config({ difficulty: 'appetizer' }), B);
    expect(easy.res).toMatchObject({ snacks: 6.5, hull: 5 });
    const hard = api.createRun(config({ difficulty: 'spicy' }), B);
    expect(hard.res).toMatchObject({ snacks: 4.5, hull: 3 });
    expect(hard.stats.hungerMul).toBeCloseTo(1.2);
  });
});

describe('map and Cruise', () => {
  it('travels only along edges', () => {
    const run = onMap();
    expect(api.canTravel(run, map, 1)).toBe(true);
    expect(api.canTravel(run, map, 2)).toBe(false);
    expect(() => api.chooseDestination(run, map, 2)).toThrow(/no route/);
    run.targetNodeId = -1;
    expect(() => api.beginCruise(run, map, B)).toThrow(/destination/);
  });

  it('refuses a closed route', () => {
    const run = onMap({ targetNodeId: -1 });
    expect(() => api.chooseDestination(run, map, 1, [1])).toThrow(/closed/);
    expect(run.targetNodeId).toBe(-1);
    api.chooseDestination(run, map, 1, [2]);
    expect(run.targetNodeId).toBe(1);
  });

  it('starts the leg on the exit bearing without a tow', () => {
    const run = onMap({ exitBearing: -1.2 });
    const { start, towed } = api.beginCruise(run, map, B);
    expect(start).toEqual({ bearing: -1.2, w: run.w, targetNode: 1 });
    expect(towed).toBe(false);
    expect(run.res.snacks).toBe(5);
  });

  it('tows a bad exit bearing once and drops the ship on its course', () => {
    const run = onMap({ exitBearing: -2.8 });
    const winding = structuredClone(map);
    winding.edges.find((e) => e.from === run.nodeId && e.to === run.targetNodeId)!.bearing = 0.2;
    const { start, towed } = api.beginCruise(run, winding, B);
    expect(towed).toBe(true);
    expect(start.bearing).toBe(0.2);
    expect(run.exitBearing).toBe(0.2);
    expect(run.res.snacks).toBeCloseTo(4.25, 12);
    expect(() => api.beginCruise(run, map, B)).toThrow(/phase map/);
    expect(run.res.snacks).toBeCloseTo(4.25, 12);
  });

  it('aims a towed ship at where its destination stands on the course', () => {
    const at = (nodeId: number, x: number) => ({ nodeId, x, y: 50, captureRadius: 90, rings: [] });
    const leg = { length: 1000, destinations: [at(9, -400), at(1, 300)] };
    const towed = onMap({ exitBearing: 2 });
    expect(api.beginCruise(towed, map, B, leg).start.bearing).toBeCloseTo(Math.atan(0.3), 12);
    // A ship under its own power keeps its bearing.
    expect(api.beginCruise(onMap({ exitBearing: 1 }), map, B, leg).start.bearing).toBe(1);
  });

  it('starts a flight with at least one boost', () => {
    const fly = (boost: number) => {
      const run = onMap();
      run.res.boost = boost;
      api.beginCruise(run, map, B);
      return run.res.boost;
    };
    expect([0, 1, 3].map(fly)).toEqual([1, 1, 3]);
  });

  it('starves when the tow eats the last snacks', () => {
    const run = onMap({ exitBearing: 2 });
    run.res.snacks = 0.5;
    api.beginCruise(run, map, B);
    expect(run).toMatchObject({ status: 'starved', phase: 'ended' });
    expect(run.res.snacks).toBe(0);
  });

  it('books the arrival', () => {
    const run = onMap();
    api.beginCruise(run, map, B);
    const res = { ...run.res, snacks: 3.5 };
    api.applyCruiseResult(
      run,
      map,
      cruiseResult(run, { res, w: 0.6, shipYears: 900, galaxyYears: 1100, entryQuality: 0.4 }),
      B,
    );
    expect(run).toMatchObject({
      phase: 'transit',
      nodeId: 1,
      layer: 1,
      targetNodeId: -1,
      w: 0.6,
      maxW: 0.6,
      shipYears: 900,
      galaxyYears: 1100,
      entryQuality: 0.4,
    });
    expect(run.res).toEqual(res);
    expect(run.res).not.toBe(res);
    expect(run.distanceLy).toBeCloseTo(26700 - 624, -1);
  });

  it.each(['destroyed', 'starved'] as const)('ends the run when the leg ends %s', (outcome) => {
    const run = onMap();
    api.beginCruise(run, map, B);
    api.applyCruiseResult(run, map, cruiseResult(run, { outcome, nodeId: -1 }), B);
    expect(run).toMatchObject({ status: outcome, phase: 'ended', nodeId: 0 });
  });

  it('enters the finale on the last layer', () => {
    const run = onMap({ nodeId: 10, layer: 10, targetNodeId: 11 });
    api.beginCruise(run, map, B);
    api.applyCruiseResult(run, map, cruiseResult(run), B);
    expect(run).toMatchObject({ phase: 'finale', layer: 11, distanceLy: 0 });
  });
});

describe('boosts', () => {
  it('are full at every system and at least one in every flight, never more than fit', () => {
    const map = makeMap();
    const run = api.createRun(config(), B);
    run.res.boost = 0;
    api.beginTransit(run, makeSpec(0), 1, B);
    expect(run.res.boost).toBe(run.stats.maxBoost);
    for (const [left, expected] of [
      [0, 1],
      [2, 2],
    ] as const) {
      const flying = { ...run, phase: 'map' as const, res: { ...run.res, boost: left } };
      api.chooseDestination(flying, map, 1);
      api.beginCruise(flying, map, B);
      expect(flying.res.boost).toBe(expected);
    }
  });
});

describe('Transit', () => {
  it('books scrap and exotic matter in whole pieces, and snacks in parts', () => {
    const run = api.createRun(config(), B);
    const res = { ...run.res, scrap: 24.6, exotic: 0.9999999, snacks: 4.15 };
    const result = transitResult(run, { res });
    api.applyTransitResult(run, map, makeSpec(0), result, 0, B);
    expect(run.res).toMatchObject({ scrap: 24, exotic: 1, snacks: 4.15 });
  });

  it('needs a good approach or the scanner to choose the lane', () => {
    const run = api.createRun(config(), B);
    const spec = makeSpec(0);
    expect(api.beginTransit(run, spec, 2, B)).toEqual({ lane: 2, w: 0.3 });
    run.entryQuality = 0.4;
    expect(api.laneChoiceAllowed(run)).toBe(false);
    expect(api.beginTransit(run, spec, 2, B).lane).toBe(1);
    expect(api.beginTransit(run, spec, 2, B, 0).lane).toBe(0);
    expect(api.beginTransit(run, spec, 2, B, undefined).lane).toBe(1);
    run.perks.push('scanner');
    expect(api.beginTransit(run, spec, 2, B, 0).lane).toBe(2);
    run.entryQuality = 3 / 5;
    run.perks = [];
    expect(api.laneChoiceAllowed(run)).toBe(true);
  });

  it('refills the boosts on entry, without taking any away', () => {
    const run = api.createRun(config(), B);
    const enter = (share: number, boost: number) => {
      run.res.boost = boost;
      const balance = { ...B, run: { ...B.run, boostRefillSystem: share } };
      api.beginTransit(run, makeSpec(0), 1, balance);
      return run.res.boost;
    };
    expect(run.stats.maxBoost).toBe(3);
    expect(enter(1, 0)).toBe(3);
    expect(enter(0.5, 0)).toBe(2);
    expect(enter(0.5, 3)).toBe(3);
    expect(enter(0, 1)).toBe(1);
  });

  it('adds the tailwind once, however often it is asked, up to the cap', () => {
    const run = api.createRun(config(), B);
    run.perks.push('tailwind');
    api.beginTransit(run, makeSpec(0), 1, B);
    const entry = api.beginTransit(run, makeSpec(0), 1, B);
    expect(entry.w).toBeCloseTo(0.32, 12);
    expect(api.entryRapidity(run, B)).toBe(entry.w);
    const stage = api.applyTransitResult(
      run,
      map,
      makeSpec(0),
      transitResult(run, { w: 0.5 }),
      0,
      B,
    );
    expect(stage.wIn).toBeCloseTo(0.32, 12);
    Object.assign(run, { phase: 'transit', w: B.run.maxW });
    expect(api.beginTransit(run, makeSpec(0), 1, B).w).toBe(B.run.maxW);
  });

  it('books the stage and converts its seconds to years', () => {
    const run = api.createRun(config({ difficulty: 'spicy' }), B);
    const stage = api.applyTransitResult(
      run,
      map,
      makeSpec(0),
      transitResult(run, {
        w: 0.6,
        exitBearing: 0.2,
        rationsUsed: 0.12,
        properSeconds: 50,
        systemSeconds: 60,
        damageTaken: 1,
        tethers: 3,
        bestSling: 0.2,
      }),
      0.4,
      B,
    );
    expect(stage).toMatchObject({
      nodeId: 0,
      archetype: 'sunlike',
      wIn: 0.3,
      wOut: 0.6,
      dwAce: 0.4,
      damageTaken: 1,
      tethers: 3,
      bestSling: 0.2,
      exitBearing: 0.2,
    });
    expect(stage.dwPar).toBeCloseTo(2.7 / 11, 12);
    expect(run.history).toEqual([stage]);
    expect(run).toMatchObject({ phase: 'upgrade', w: 0.6, maxW: 0.6, exitBearing: 0.2 });
    expect(run.shipYears).toBeCloseTo(50 * 0.002 * map.tauStarYears, 9);
    expect(run.galaxyYears).toBeCloseTo(60 * 0.002 * map.tauStarYears, 9);
  });

  it.each(['destroyed', 'swallowed', 'starved'] as const)('ends the run when %s', (outcome) => {
    const run = api.createRun(config(), B);
    api.applyTransitResult(run, map, makeSpec(0), transitResult(run, { outcome }), 0, B);
    expect(run).toMatchObject({ status: outcome, phase: 'ended', offer: null });
  });

  it('ends the run when the last pip or the last snack went on the exit tick', () => {
    for (const [kind, status] of [
      ['hull', 'destroyed'],
      ['snacks', 'starved'],
    ] as const) {
      const run = api.createRun(config(), B);
      const res = { ...run.res, [kind]: 0 };
      api.applyTransitResult(run, map, makeSpec(0), transitResult(run, { res }), 0, B);
      expect(run.status).toBe(status);
    }
  });

  it('opens the shop at a docked outpost and nothing at a missed one', () => {
    const spec = makeSpec(0, 'outpost');
    const docked = api.createRun(config(), B);
    api.applyTransitResult(
      docked,
      map,
      spec,
      transitResult(docked, { outcome: 'docked', exitBearing: 9 }),
      0,
      B,
    );
    expect(docked).toMatchObject({ phase: 'upgrade', exitBearing: 0 });
    expect(docked.offer?.cards).toHaveLength(8);
    const missed = api.createRun(config(), B);
    api.applyTransitResult(missed, map, spec, transitResult(missed), 0, B);
    expect(missed).toMatchObject({ phase: 'map', offer: null });
  });

  describe('the house doggy bag', () => {
    /** Docks at the kiosk in the home slot and returns the run. The onward leg is 624 ly. */
    function dock(snacks: number, w: number, outcome: 'docked' | 'exited' = 'docked'): RunState {
      const run = api.createRun(config(), B);
      const res = { ...run.res, snacks };
      api.applyTransitResult(
        run,
        map,
        makeSpec(0, 'outpost'),
        transitResult(run, { outcome, w, res }),
        0,
        B,
      );
      return run;
    }
    const legCost = (w: number) => api.legRations(map.edges[0]!.legLy, w, map.tauStarYears, 1);

    it('tops a starving crew up to the next leg plus the margin', () => {
      const run = dock(0.2, 0.4);
      expect(run.res.snacks).toBeCloseTo(legCost(0.4) + 0.5, 12);
      expect(dock(0, 0.4)).toMatchObject({ status: 'active', phase: 'upgrade' });
    });

    it('gives nothing to a crew with enough, or one that flew past', () => {
      expect(dock(4, 0.4).res.snacks).toBe(4);
      expect(dock(0.2, 0.4, 'exited').res.snacks).toBe(0.2);
    });

    it('may overfill the pantry, and the extra survives the shop and the leg', () => {
      const long = structuredClone(map);
      long.edges[0]!.legLy *= 6;
      const run = api.createRun(config(), B);
      const slow = transitResult(run, { outcome: 'docked', w: 0.3 });
      api.applyTransitResult(run, long, makeSpec(0, 'outpost'), slow, 0, B);
      const bag = 6 * legCost(0.3) + 0.5;
      expect(bag).toBeGreaterThan(run.stats.maxSnacks);
      expect(run.res.snacks).toBeCloseTo(bag, 12);
      run.res.scrap = 200;
      api.acceptCard(run, 0, B);
      expect(run.res.snacks).toBeCloseTo(bag, 12);
      expect(run.offer!.cards.find((c) => c.id === 'rations')!.affordable).toBe(false);
      api.acceptCard(run, null, B);
      api.chooseDestination(run, long, 1);
      api.beginCruise(run, long, B);
      const res = { ...run.res, snacks: bag - 0.1 };
      api.applyCruiseResult(run, long, cruiseResult(run, { res }), B);
      expect(run.res.snacks).toBeCloseTo(bag - 0.1, 12);
    });
  });

  it('wins by docking at the finale', () => {
    const run = atFinale();
    api.applyTransitResult(
      run,
      map,
      makeSpec(11, 'sgrA'),
      transitResult(run, { outcome: 'docked' }),
      0,
      B,
    );
    expect(run).toMatchObject({ status: 'won', phase: 'ended' });
  });

  it('tows the ship back for another try after flying past the diner', () => {
    const run = atFinale();
    const spec = makeSpec(11, 'sgrA');
    api.applyTransitResult(run, map, spec, transitResult(run, { w: 2 }), 0, B);
    expect(run).toMatchObject({ status: 'active', phase: 'finale', w: 2 });
    expect(run.res.snacks).toBeCloseTo(4.25, 12);
    expect(api.beginTransit(run, spec, 1, B).w).toBe(2);
  });
});

describe('guards', () => {
  it('throws a descriptive error in the wrong phase, changing nothing', () => {
    const run = api.createRun(config(), B);
    const before = structuredClone(run);
    const spec = makeSpec(0);
    const calls: [string, () => unknown][] = [
      ['chooseDestination', () => api.chooseDestination(run, map, 1)],
      ['beginCruise', () => api.beginCruise(run, map, B)],
      ['applyCruiseResult', () => api.applyCruiseResult(run, map, cruiseResult(run), B)],
      ['makeOffer', () => api.makeOffer(run, spec, makeRng(1), B)],
      ['acceptCard', () => api.acceptCard(run, null, B)],
    ];
    for (const [name, call] of calls) expect(call).toThrow(new RegExp(`${name}.*transit`));
    expect(run).toEqual(before);
    run.phase = 'map';
    expect(() => api.beginTransit(run, spec, 1, B)).toThrow(/beginTransit.*map/);
    expect(() => api.applyTransitResult(run, map, spec, transitResult(run), 0, B)).toThrow(/map/);
  });

  it('rejects a spec for another node and broken numbers', () => {
    const run = api.createRun(config(), B);
    expect(() => api.beginTransit(run, makeSpec(3), 1, B)).toThrow(/node 3/);
    expect(() =>
      api.applyTransitResult(run, map, makeSpec(0), transitResult(run, { w: Number.NaN }), 0, B),
    ).toThrow(/NaN/);
  });
});
