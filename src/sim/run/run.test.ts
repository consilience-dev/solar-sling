/** Whole runs: the scripted par run of 07-economy §7, perks and score in play, and random runs. */
import { describe, expect, it } from 'vitest';
import type { CruiseOutcome } from '@/contracts/cruise';
import { type ResourceKind, type RunState, UPGRADE_IDS } from '@/contracts/run';
import type { TransitOutcome, TransitResult } from '@/contracts/transit';
import { cosh } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import * as api from './index';
import {
  B,
  config,
  cruiseResult,
  FED,
  makeMap,
  makeSpec,
  nothing,
  transitResult,
} from './test-fixtures';

const STAGE_SECONDS = 55; // as in the reference model

/** Flies straight legs with a fixed share of par gain in every system. Returns the last leg flown too. */
function scriptedRun(gainShare: number): { run: RunState; leg: number } {
  const map = makeMap();
  const run = api.createRun(config(), B);
  let leg = -1;
  while (run.phase !== 'finale' && run.status === 'active') {
    const spec = makeSpec(run.nodeId);
    const entry = api.beginTransit(run, spec, 1, B);
    const k = run.layer;
    const used = (B.hunger.transitRationsPerSecond * STAGE_SECONDS) / cosh(entry.w);
    const w = entry.w + gainShare * (map.parW[k + 1]! - map.parW[k]!);
    const snacks = Math.min(run.stats.maxSnacks, run.res.snacks - used + B.par.parSnackIncome);
    const flown = {
      w,
      res: { ...run.res, snacks },
      rationsUsed: used,
      properSeconds: STAGE_SECONDS / cosh(entry.w),
      systemSeconds: STAGE_SECONDS,
    };
    api.applyTransitResult(run, map, spec, transitResult(run, flown), 0, B);
    api.acceptCard(run, null, B);

    leg = k;
    api.chooseDestination(run, map, k + 1);
    api.beginCruise(run, map, B);
    const legLy = map.edges[k]!.legLy;
    const cost = api.legRations(legLy, run.w, map.tauStarYears, run.stats.hungerMul);
    const left = run.res.snacks - cost;
    api.applyCruiseResult(
      run,
      map,
      cruiseResult(run, {
        outcome: left > 0 ? 'arrived' : 'starved',
        res: { ...run.res, snacks: left },
        shipYears: cost * map.tauStarYears,
      }),
      B,
    );
  }
  return { run, leg };
}

describe('the scripted par run', () => {
  it('reaches the finale with 3.1 rations at par', () => {
    const { run } = scriptedRun(1);
    expect(run).toMatchObject({ phase: 'finale', status: 'active', distanceLy: 0 });
    expect(Math.abs(run.res.snacks - 3.1)).toBeLessThan(0.2);
    expect(run.w).toBeCloseTo(3, 9);
    expect(Math.abs(run.shipYears - 9900)).toBeLessThan(700);
  });

  it('matches the reference model behind par', () => {
    expect(scriptedRun(0.9).run.res.snacks).toBeCloseTo(1.6, 1);
    const slow = scriptedRun(0.8);
    expect(slow.run.status).toBe('starved');
    expect(slow.leg).toBe(7);
  });
});

/** A run in the home system that owns `perks`. */
function home(...perks: string[]): RunState {
  const run = api.createRun(config(), B);
  run.perks.push(...perks);
  run.stats = api.shipStats(run.upgrades, run.perks, 'main', B);
  return run;
}
const map = makeMap();
function finish(run: RunState, over: Partial<TransitResult> = {}) {
  return api.applyTransitResult(run, map, makeSpec(run.nodeId), transitResult(run, over), 0, B);
}

describe('perks that act on the run', () => {
  it('gourmet adds a quarter to snack pickups in both modes, up to capacity', () => {
    const collected = { ...nothing(), snacks: 2 };
    const run = home('gourmet');
    finish(run, { collected });
    expect(run.res.snacks).toBeCloseTo(5.5, 12);
    api.acceptCard(run, null, B);
    api.chooseDestination(run, map, 1);
    api.beginCruise(run, map, B);
    api.applyCruiseResult(run, map, cruiseResult(run, { collected }), B);
    expect(run.res.snacks).toBeCloseTo(6, 12);
    finish(run, { collected: { ...nothing(), snacks: 40 } });
    expect(run.res.snacks).toBe(8);
  });

  it('tipJar pays only for a stage without damage', () => {
    const clean = home('tipJar');
    finish(clean);
    expect(clean.res.scrap).toBe(15);
    const hit = home('tipJar');
    finish(hit, { damageTaken: 1 });
    expect(hit.res.scrap).toBe(0);
  });

  it('leftovers save one starving crew in Transit, and only one', () => {
    const run = home('leftovers');
    const res = { ...run.res, snacks: 0 };
    finish(run, { outcome: 'starved', res });
    expect(run).toMatchObject({ status: 'active', phase: 'upgrade' });
    expect(run.res.snacks).toBe(1);
    // The perk must stay used in a saved and reloaded run.
    const loaded = JSON.parse(JSON.stringify(run)) as RunState;
    loaded.phase = 'transit';
    finish(loaded, { outcome: 'starved', res });
    expect(loaded).toMatchObject({ status: 'starved', phase: 'ended' });
  });

  it('leftovers carry a crew that starves mid-leg to its destination', () => {
    const run = home('leftovers');
    finish(run);
    api.acceptCard(run, null, B);
    api.chooseDestination(run, map, 1);
    api.beginCruise(run, map, B);
    const res = { ...run.res, snacks: 0 };
    api.applyCruiseResult(run, map, cruiseResult(run, { outcome: 'starved', nodeId: -1, res }), B);
    expect(run).toMatchObject({ phase: 'transit', nodeId: 1, layer: 1, entryQuality: 0 });
    expect(run.res.snacks).toBe(1);
  });

  it('leftovers do not save a wreck', () => {
    const run = home('leftovers');
    finish(run, { outcome: 'destroyed', res: { ...run.res, snacks: 0, hull: 0 } });
    expect(run.status).toBe('destroyed');
  });
});

describe('score', () => {
  const played = { dwGained: 0.5, perfects: 2, pickupCount: 3 };

  it('adds up gains, pickups, perfect slings, a clean stage and beating par', () => {
    const run = home();
    finish(run, { ...played, w: 0.6 });
    expect(run.score).toBeCloseTo(500 + 30 + 300 + 300 + 250, 9);
  });

  it('leaves out the bonuses that were not earned', () => {
    const run = home();
    finish(run, { ...played, w: map.parW[1]!, damageTaken: 1 });
    expect(run.score).toBeCloseTo(500 + 30 + 300, 9);
    const dead = home();
    finish(dead, { ...played, w: 2, outcome: 'swallowed' });
    expect(dead.score).toBeCloseTo(500 + 30 + 300, 9);
  });

  it('scores the flying on a leg', () => {
    const run = home();
    finish(run, { damageTaken: 1 });
    api.acceptCard(run, null, B);
    api.chooseDestination(run, map, 1);
    api.beginCruise(run, map, B);
    const flown = { pickupCount: 4, cleanRings: 3, demolished: 2, bestFlow: 5.5 };
    api.applyCruiseResult(run, map, cruiseResult(run, flown), B);
    expect(run.score).toBeCloseTo(4 * 10 + 3 * 40 + 2 * 60 + 5.5 * 10, 9);
  });

  it('ignores speed at the finale, gained or shed', () => {
    const finale = { phase: 'finale', nodeId: 11, layer: 11, w: 3 } as const;
    const scores = [
      { w: 0.2, dwGained: 0 },
      { w: 3.2, dwGained: 0.4 },
    ].map((speed) => {
      const run = Object.assign(home(), finale);
      finish(run, { ...speed, outcome: 'docked' });
      return run.score;
    });
    expect(scores).toEqual([300 + 5000 + 5 * 400, 300 + 5000 + 5 * 400]);
  });

  it('pays for winning and for the rations left, but not for flying past the diner', () => {
    const run = Object.assign(home(), { phase: 'finale', nodeId: 11, layer: 11 });
    finish(run);
    expect(run.score).toBe(0);
    finish(run, { outcome: 'docked', res: { ...run.res, snacks: 2.5 } });
    expect(run.score).toBeCloseTo(300 + 5000 + 2.5 * 400, 9);
  });
});

describe.each([
  { hunger: 'on', balance: B, endings: ['destroyed', 'starved', 'swallowed', 'won'] },
  { hunger: 'off', balance: FED, endings: ['destroyed', 'swallowed', 'won'] },
])('random runs with hunger $hunger', ({ hunger, balance, endings }) => {
  const PHASES = ['map', 'cruise', 'transit', 'upgrade', 'finale', 'ended'];

  function check(run: RunState, snacksLimit: number): void {
    const { res, stats } = run;
    const caps = {
      fuel: stats.maxFuel,
      snacks: Math.max(stats.maxSnacks, snacksLimit),
      boost: stats.maxBoost,
      hull: stats.maxHull,
    };
    // Plain comparisons with one assertion at the end: `expect` in a loop this hot takes seconds on CI.
    const wrong: string[] = [];
    const rule = (ok: boolean, name: string) => {
      if (!ok) wrong.push(name);
    };
    for (const [kind, value] of Object.entries(res)) {
      rule(value >= 0 && value <= (caps[kind as keyof typeof caps] ?? 1e9), `${kind} ${value}`);
    }
    for (const key of ['score', 'shipYears', 'galaxyYears', 'distanceLy', 'exitBearing'] as const) {
      rule(Number.isFinite(run[key]), `${key} ${run[key]}`);
    }
    rule(run.w >= balance.run.minW && run.w <= balance.run.maxW, `w ${run.w}`);
    rule(PHASES.includes(run.phase), `phase ${run.phase}`);
    rule((run.phase === 'ended') === (run.status !== 'active'), `${run.phase} but ${run.status}`);
    rule(
      run.status !== 'active' || (res.hull > 0 && (hunger === 'off' || res.snacks > 0)),
      'flying on empty',
    );
    rule(
      UPGRADE_IDS.every((id) => run.upgrades[id] >= 0 && run.upgrades[id] <= 3),
      'upgrade level',
    );
    rule(new Set(run.perks).size === run.perks.length, 'perk owned twice');
    if (wrong.length > 0) expect.fail(`seed ${run.config.seed}: ${wrong.join(', ')}`);
  }

  function play(seed: number): RunState {
    const rng = makeRng(seed);
    const length = rng.pick(['snack', 'full'] as const);
    const difficulty = rng.pick(['appetizer', 'main', 'spicy'] as const);
    const galaxy = makeMap(api.layerCount(length, balance), 3);
    const run = api.createRun(config({ seed, length, difficulty }), balance);
    // Sims may hand back slightly out-of-range numbers on the last tick, so the ranges overshoot.
    const flown = () => {
      const collected = nothing();
      const res = { ...run.res };
      const size: Record<ResourceKind, number> = {
        fuel: 60,
        snacks: 3,
        scrap: 60,
        exotic: 2,
        boost: 2,
        hull: 1,
      };
      for (const kind of Object.keys(size) as ResourceKind[]) {
        if (rng.chance(0.6)) collected[kind] = rng.int(0, size[kind]);
        res[kind] += collected[kind];
      }
      res.fuel -= rng.range(0, 60);
      res.snacks -= rng.range(0, 2);
      if (rng.chance(0.15)) res.hull -= 1;
      return { res, collected, w: run.w + rng.range(-0.2, 0.6), rationsUsed: rng.range(0, 2) };
    };
    for (let i = 0; i < 200 && run.phase !== 'ended'; i++) {
      const snacksBefore = run.res.snacks;
      if (run.phase === 'transit' || run.phase === 'finale') {
        const spec = makeSpec(run.nodeId, rng.chance(0.2) ? 'outpost' : 'sunlike');
        api.beginTransit(run, spec, rng.int(0, 2), balance);
        const outcome = rng.pick<TransitOutcome>([
          ...Array<TransitOutcome>(12).fill('exited'),
          ...Array<TransitOutcome>(
            spec.archetype === 'outpost' || run.phase === 'finale' ? 12 : 0,
          ).fill('docked'),
          'destroyed',
          'swallowed',
          'starved',
        ]);
        const result: TransitResult = {
          ...transitResult(run, flown()),
          outcome,
          exitBearing: rng.range(-3, 3),
          systemSeconds: rng.range(0, 90),
          dwGained: rng.range(0, 1),
          damageTaken: rng.int(0, 1),
          perfects: rng.int(0, 3),
          pickupCount: rng.int(0, 9),
        };
        api.applyTransitResult(run, galaxy, spec, result, 0, balance);
      } else if (run.phase === 'upgrade') {
        const spec = makeSpec(run.nodeId);
        api.makeOffer(run, spec, rng, balance);
        if (rng.chance(0.3)) api.rerollOffer(run, spec, rng, balance);
        const { cards } = run.offer!;
        const leave = cards.length === 0 || rng.chance(0.2);
        api.acceptCard(run, leave ? null : rng.int(0, cards.length - 1), balance);
      } else if (run.phase === 'map') {
        const routes = galaxy.nodes.filter((n) => api.canTravel(run, galaxy, n.id));
        api.chooseDestination(run, galaxy, rng.pick(routes).id);
        api.beginCruise(run, galaxy, balance);
      } else {
        const outcome = rng.pick<CruiseOutcome>([
          ...Array<CruiseOutcome>(18).fill('arrived'),
          'destroyed',
          'starved',
        ]);
        const years = { shipYears: rng.range(0, 3000), galaxyYears: rng.range(500, 7000) };
        const result = { ...flown(), ...years, outcome, entryQuality: rng.float() };
        api.applyCruiseResult(run, galaxy, cruiseResult(run, result), balance);
      }
      // Only a kiosk's doggy bag may overfill the pantry. Everything else can just use the extra up.
      const bagged = run.phase === 'upgrade' && run.history.at(-1)!.archetype === 'outpost';
      check(run, bagged ? Number.POSITIVE_INFINITY : snacksBefore);
    }
    return run;
  }

  it('2,000 of them stay legal, end, and reach every ending', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 2000; seed++) {
      const run = play(seed);
      expect(run.phase).toBe('ended');
      seen.add(run.status);
    }
    expect([...seen].sort()).toEqual(endings);
  });

  it('replay identically from the same seed', () => {
    for (let seed = 0; seed < 20; seed++) expect(play(seed)).toEqual(play(seed));
  });
});
