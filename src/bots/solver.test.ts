import { describe, expect, it, vi } from 'vitest';
import type { SystemSpec, TransitEntry } from '@/contracts';
import { C_SU, TICK_HZ } from '@/contracts';
import { TAU } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import { TRANSIT_FIXTURES, transitSim } from '@/sim/transit';
import type { SimState } from '@/sim/transit/state';
import { BALANCE } from '@/sim/transit/test-kit';
import { bearingOf, blankShip, copyShip, End, FlightModel, rapidity } from './model';
import { acceptable, drain, PlanSearch } from './search';
import {
  findAce,
  findSimple,
  flyPolicy,
  goalOf,
  NO_INPUT,
  passThroughLanes,
  planFollower,
  type SolvedPlan,
  SystemSolver,
} from './solver';
import { SimpleStrategy } from './strategy';

/** Searches take seconds, more on a busy machine. */
vi.setConfig({ testTimeout: 60_000 });

const STATS = BALANCE.ship;
const NAMES = Object.keys(TRANSIT_FIXTURES) as (keyof typeof TRANSIT_FIXTURES)[];
const spec = (name: keyof typeof TRANSIT_FIXTURES): SystemSpec => TRANSIT_FIXTURES[name].spec;
const ENTRY: TransitEntry = { lane: 0, w: 0.3 };

function replay(system: SystemSpec, w: number, plan: SolvedPlan, boost = false) {
  const s = new SystemSolver(system, STATS, BALANCE).launch({ lane: plan.lane, w }, boost);
  flyPolicy(s, planFollower(plan));
  return s;
}

describe('ace plans', () => {
  it('beat the hand-found golden path through fxSunlike', () => {
    const golden = 1.024788541;
    const plan = findAce(spec('fxSunlike'), ENTRY, STATS, BALANCE)!;
    expect(plan.wOut).toBeGreaterThan(golden);
    expect(plan.damage).toBe(0);
    expect(plan.slings.length).toBeLessThanOrEqual(BALANCE.par.aceMaxSwings);
  });

  /** The best known gains come from dozens of searches with four times the budget and other seeds. */
  it('come within 10% of the best known gains on average', () => {
    const known = { fxSunlike: 1.59, fxBinary: 1.788, fxFlare: 1.203, fxEccentric: 1.181 };
    const shares = Object.entries(known).map(([name, best]) => {
      const plan = findAce(spec(name as keyof typeof known), ENTRY, STATS, BALANCE)!;
      return plan.dw / best;
    });
    expect(shares.reduce((a, b) => a + b) / shares.length).toBeGreaterThan(0.9);
    expect(Math.min(...shares)).toBeGreaterThan(0.8);
  });

  it('come out the same every time', () => {
    const run = () => findAce(spec('fxBinary'), ENTRY, STATS, BALANCE, 1_000_000);
    expect(run()).toEqual(run());
  });

  it('report exactly what the real sim does when they are replayed', () => {
    for (const name of NAMES) {
      const plan = findAce(spec(name), ENTRY, STATS, BALANCE, 1_000_000);
      if (plan === null) continue;
      const s = replay(spec(name), ENTRY.w, plan);
      expect(s.w, name).toBe(plan.wOut);
      expect(s.damageTaken, name).toBe(0);
      expect(s.exitBearing, name).toBe(plan.exitBearing);
    }
  });

  it('never fall into the black hole', () => {
    for (const w of [0.3, 0.8, 1.6]) {
      for (const lane of [0, 1, 2]) {
        const plan = findAce(spec('fxBlackHole'), { lane, w }, STATS, BALANCE, 1_000_000);
        if (plan === null) continue;
        expect(replay(spec('fxBlackHole'), w, plan).outcome).toBe('exited');
      }
    }
  });

  it('gain nothing where there is nothing to grab', () => {
    const plan = findAce(spec('fxEmpty'), ENTRY, STATS, BALANCE)!;
    expect(plan.slings).toEqual([]);
    expect(plan.dw).toBeCloseTo(0, 9);
  });

  it('dock at the outpost', () => {
    const plan = findAce(spec('fxDock'), ENTRY, STATS, BALANCE)!;
    expect(replay(spec('fxDock'), ENTRY.w, plan).outcome).toBe('docked');
  });

  it('stop and go: solving in slices gives the plan of solving at once', () => {
    const solver = () => new SystemSolver(spec('fxSunlike'), STATS, BALANCE);
    const steps = solver().aceSteps(ENTRY, { budget: 1_000_000 });
    let slices = 0;
    let r = steps.next();
    for (; !r.done; r = steps.next()) slices++;
    expect(slices).toBeGreaterThan(50);
    expect(r.value).toEqual(solver().ace(ENTRY, { budget: 1_000_000 }));
  });
});

/** Every flight that the search ranks highly must happen in the real sim too, not only the winner. */
it('all the best plans of a search hold up in the real sim', () => {
  let checked = 0;
  for (const name of NAMES) {
    const system = spec(name);
    const solver = new SystemSolver(system, STATS, BALANCE);
    for (const [lane, w] of [
      [0, 0.3],
      [1, 0.6],
      [2, 1.2],
    ] as const) {
      const start = solver.model.shipFrom(solver.launch({ lane, w }), blankShip());
      const search = new PlanSearch(solver.model, solver.goal, { budget: 400_000, keep: 12 });
      for (const plan of search.run([start])) {
        const s = solver.launch({ lane, w });
        const presses = plan.swings;
        const input = { ...NO_INPUT };
        while (s.outcome === null && s.damageTaken === 0) {
          const tick = s.tick + 1;
          const held = presses.find((p) => tick >= p.press && tick < p.release);
          input.anchor = held !== undefined;
          input.reel = held?.reel ?? 0;
          transitSim.step(s, input);
        }
        const label = `${name} lane ${lane} w ${w} ${JSON.stringify(plan.swings)}`;
        expect(s.damageTaken, label).toBe(0);
        expect(['exited', 'docked'], label).toContain(s.outcome);
        checked++;
      }
    }
  }
  expect(checked).toBeGreaterThan(100);
});

describe('against brute force on a star and one planet', () => {
  const sunlike = spec('fxSunlike');
  const tiny: SystemSpec = {
    ...sunlike,
    radius: 260,
    bodies: sunlike.bodies.slice(0, 2),
    pickups: [],
    entryLanes: [{ offset: -80, label: 'centre' }],
  };
  const entry = { lane: 0, w: 0.3 };

  /** Best gain of one swing over every press tick and every release tick. */
  function bruteForce(): number {
    const model = new FlightModel(tiny, STATS, BALANCE);
    const goal = goalOf(tiny);
    const sim = new SystemSolver(tiny, STATS, BALANCE).launch(entry);
    const start = model.shipFrom(sim, blankShip());
    let best = 0;
    let lastGrab = -1;
    for (let press = 1; press < 60 * TICK_HZ; press++) {
      const end = model.coast(start, press, Infinity);
      if (end !== End.Engaged) break;
      const grab = model.at.tick;
      if (grab === lastGrab) continue;
      lastGrab = grab;
      const ship = copyShip(blankShip(), model.at);
      model.swing(ship, model.holdBody, grab + 1);
      const out = blankShip();
      for (let i = 0; i < model.holdCount; i++) {
        if (model.letGo(i, out) < 0) continue;
        if (model.coast(out) !== End.Exited) continue;
        if (!acceptable(goal, bearingOf(model.at))) continue;
        best = Math.max(best, rapidity(model.at) - entry.w);
      }
    }
    return best;
  }

  it('finds a single swing within 3% of the best there is', () => {
    const best = bruteForce();
    const plan = findAce(tiny, entry, STATS, BALANCE, undefined, { maxSlings: 1, steer: false })!;
    expect(best).toBeGreaterThan(0.05);
    expect(plan.dw).toBeGreaterThan(0.97 * best);
  });
});

describe('simple plans', () => {
  it('keep to a few swings and a little fuel, and never promise more than exact timing gives', () => {
    for (const name of ['fxSunlike', 'fxBinary', 'fxEmpty'] as const) {
      const found = findSimple(spec(name), ENTRY, STATS, BALANCE, BALANCE.par.simpleJitterMs)!;
      expect(found.plan.slings.length).toBeLessThanOrEqual(BALANCE.par.simpleMaxSwings);
      expect(found.worstDw).toBeLessThanOrEqual(found.plan.earned + 1e-9);
      expect(replay(spec(name), ENTRY.w, found.plan).w).toBe(found.plan.wOut);
    }
  });

  it('find the safe swing around a fast planet, although most releases fly off backward', () => {
    const base = spec('fxSunlike');
    const star = base.bodies[0]!;
    const planet = base.bodies[1]!;
    const a = 100;
    const beta = 0.59;
    const fast: SystemSpec = {
      ...base,
      radius: 300,
      pickups: [],
      bodies: [
        { ...star, anchor: null },
        {
          ...planet,
          orbit: { ...planet.orbit!, a, e: 0, period: (TAU * a) / (beta * C_SU) },
        },
      ],
      entryLanes: [{ offset: -80, label: 'port' }],
    };
    const found = findSimple(fast, { lane: 0, w: 1 }, STATS, BALANCE, 0)!;
    expect(found.worstDw).toBeGreaterThan(0.3);
  });

  it('survive 200 flights with random timing errors, each swing aimed after seeing the last', () => {
    const { par, transit, run } = BALANCE;
    const system = spec('fxSunlike');
    const solver = new SystemSolver(system, STATS, BALANCE);
    const promise = solver.simple(ENTRY, par.simpleJitterMs)!.worstDw;
    const jitter = Math.ceil((par.simpleJitterMs / 1000) * TICK_HZ);
    const fuelPerTick = (transit.steerFuelPerSecond * STATS.fuelUseMul) / TICK_HZ;
    const goal = { ...solver.goal, exitBearings: [0], exitWindow: run.maxExitBearing };
    const strategy = new SimpleStrategy(solver.model, { goal, jitter, fuelPerTick });
    const first = drain(
      strategy.choose(
        solver.model.shipFrom(solver.launch(ENTRY), blankShip()),
        par.simpleMaxSwings,
        par.simpleMaxFuel,
      ),
    )!;
    const rng = makeRng(77);
    const input = { ...NO_INPUT };
    const gains: number[] = [];
    for (let trial = 0; trial < 200; trial++) {
      const s = solver.launch(ENTRY);
      let fuel = par.simpleMaxFuel;
      let swings = par.simpleMaxSwings;
      let move = first;
      for (;;) {
        const turnEnd = s.tick + (move.turn?.ticks ?? 0);
        fuel -= (move.turn?.ticks ?? 0) * fuelPerTick;
        const press = (move.swing?.press ?? Infinity) + rng.int(-jitter, jitter);
        const release = (move.swing?.release ?? Infinity) + rng.int(-jitter, jitter);
        while (s.outcome === null && s.tick + 1 < release) {
          const tick = s.tick + 1;
          input.steer = tick <= turnEnd ? move.turn!.steer : 0;
          input.anchor = tick >= press;
          transitSim.step(s, input);
        }
        input.anchor = false;
        if (s.outcome === null) transitSim.step(s, input);
        if (s.outcome !== null || move.swing === null) break;
        swings--;
        move = drain(
          strategy.choose(solver.model.shipFrom(s, blankShip()), Math.max(0, swings), fuel),
        )!;
        expect(move, `trial ${trial} is stuck`).not.toBeNull();
      }
      expect(s.outcome, `trial ${trial}`).toBe('exited');
      expect(s.damageTaken, `trial ${trial}`).toBe(0);
      expect(Math.abs(s.exitBearing), `trial ${trial}`).toBeLessThanOrEqual(run.maxExitBearing);
      gains.push((s as SimState).dwEarned);
    }
    gains.sort((a, b) => a - b);
    // The promise is made from the corners of the timing error, so flights in between may differ a little.
    expect(gains[0]).toBeGreaterThan(promise - 0.01);
    expect(gains[gains.length / 2]).toBeGreaterThan(promise);
  });
});

it('knows which lanes are safe to coast through', () => {
  for (const name of NAMES) {
    const lanes = passThroughLanes(spec(name), ENTRY.w, STATS, BALANCE);
    for (let lane = 0; lane < spec(name).entryLanes.length; lane++) {
      const s = new SystemSolver(spec(name), STATS, BALANCE).launch({ lane, w: ENTRY.w });
      while (s.outcome === null) transitSim.step(s, NO_INPUT);
      const safe = s.damageTaken === 0 && (s.outcome === 'exited' || s.outcome === 'docked');
      expect(lanes.includes(lane), `${name} lane ${lane}`).toBe(safe);
    }
  }
});
