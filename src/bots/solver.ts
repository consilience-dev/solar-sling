/** Finds slingshot plans in a system. How it works: README.md. */
import type {
  BalanceConfig,
  PlannedSling,
  ResourceKind,
  Resources,
  ShipStats,
  SystemSpec,
  TransitEntry,
  TransitInput,
  TransitPlan,
  TransitPolicy,
  TransitState,
} from '@/contracts';
import { C_SU, ShipMode, TICK_HZ } from '@/contracts';
import { atanh, tanh } from '@/core/dmath';
import { transitSim } from '@/sim/transit';
import { blankShip, copyShip, End, FlightModel, type Ship } from './model';
import { drain, type Goal, PlanSearch, type Steps, type Swing } from './search';
import { type Move, SimpleStrategy } from './strategy';

const TUNING = {
  /** An exit counts when it points within this angle of an onward route, rad (07-economy section 5). */
  exitWindow: 0.3,
  /** Course changes tried on entry, rad. Positive turns clockwise, as in TransitInput.steer. */
  nudges: [0.1, 0.2, 0.32, 0.48, 0.7],
  aceBudget: 8_000_000,
  /** Least time for an ace plan, in times it takes to coast through the middle. */
  crossings: 1.6,
  /** Sim ticks between two pauses, about 1 ms. */
  sliceTicks: 500,
  /** Damage later than this after a release can still be steered around. */
  calmTicks: 90,
  /** Ticks after the last tick of a plan before a replay is given up. */
  replayTicks: 240 * TICK_HZ,
};

/** Full steering for `ticks` ticks, starting with tick `after + 1`. */
export interface PlannedTurn {
  after: number;
  steer: number;
  ticks: number;
}

/** A sling that may fire one boost charge on the first tick after the grab. */
export interface SolvedSling extends PlannedSling {
  boost?: boolean;
}

/** TransitPlan plus inputs that the contract has no field for. */
export interface SolvedPlan extends TransitPlan {
  slings: SolvedSling[];
  /** Steering on entry, before the first sling. */
  lead?: { steer: number; ticks: number };
  /** Steering later on. Only simple plans have it. */
  turns?: PlannedTurn[];
}

export interface SimplePlan {
  plan: SolvedPlan;
  /** Gain under the worst timing errors tried. */
  worstDw: number;
}

export interface SimpleOptions {
  maxSwings?: number;
  /** Fuel that may be spent on steering in total. */
  maxFuel?: number;
}

export interface SolveOptions {
  /** Most positions to evaluate. */
  budget?: number;
  /** Allow a steering correction on entry. Default: true. */
  steer?: boolean;
  maxSlings?: number;
  /** Allow boost charges. Off by default: a certificate must not depend on them. */
  boost?: boolean;
  /** Longest stage, seconds. Infinity for no limit. */
  maxSeconds?: number;
  /** Stop at the first plan with this gain. */
  enough?: number;
  seed?: number;
}

interface Start {
  ship: Ship;
  turns: PlannedTurn[];
}

export const NO_INPUT: Readonly<TransitInput> = { anchor: false, steer: 0, boost: false };

export function goalOf(spec: SystemSpec): Goal {
  const dock = spec.dock;
  return {
    exitBearings: spec.exitBearings,
    exitWindow: TUNING.exitWindow,
    dockBody: dock === null ? -1 : dock.body,
    dockMaxRapidity: dock === null ? 0 : dock.maxRelBeta >= 1 ? Infinity : atanh(dock.maxRelBeta),
  };
}

/** Supplies for replays: the tank is full enough for a lead, and nobody starves during a stage. */
export function certifyResources(stats: ShipStats, boost = false): Resources {
  return {
    fuel: stats.maxFuel,
    snacks: stats.maxSnacks,
    scrap: 0,
    exotic: 0,
    boost: boost ? stats.maxBoost : 0,
    hull: stats.maxHull,
  };
}

/** Contracts v4 fields of `balance.par`, with their default values until every branch has them. */
const PAR_LIMITS = { aceMaxSwings: 5, aceMaxSeconds: 40, simpleMaxSwings: 3, simpleMaxFuel: 10 };
const parLimits = (balance: BalanceConfig): typeof PAR_LIMITS => ({
  ...PAR_LIMITS,
  ...balance.par,
});

/** Everything known about one system for one ship. Reuse it: the body table is shared by all searches. */
export class SystemSolver {
  readonly model: FlightModel;
  readonly goal: Goal;
  /** Flies the timing tests while `model` is in the middle of a search. */
  private readonly tester: FlightModel;
  private coasted = 0;

  constructor(
    readonly spec: SystemSpec,
    readonly stats: ShipStats,
    readonly balance: BalanceConfig,
  ) {
    this.model = new FlightModel(spec, stats, balance);
    this.tester = this.model.twin();
    this.goal = goalOf(spec);
  }

  /** Positions evaluated so far. */
  get ticksSearched(): number {
    return this.model.work + this.tester.work + this.coasted;
  }

  ace(entry: TransitEntry, options: SolveOptions = {}): SolvedPlan | null {
    return drain(this.aceSteps(entry, options));
  }

  /** The strongest plan found: highest exit rapidity without a scratch, or the quickest docking. */
  *aceSteps(entry: TransitEntry, options: SolveOptions = {}): Steps<SolvedPlan | null> {
    const starts = this.starts(entry, options);
    const limits = parLimits(this.balance);
    const seconds = options.maxSeconds ?? this.stageSeconds(entry.w);
    const found = yield* new PlanSearch(this.model, this.goal, {
      budget: options.budget ?? TUNING.aceBudget,
      maxSlings: options.maxSlings ?? limits.aceMaxSwings,
      maxTick: seconds * TICK_HZ,
      useBoost: options.boost,
      seed: options.seed,
      enough: entry.w + (options.enough ?? Infinity),
    }).steps(starts.map((s) => s.ship));
    for (const plan of found) {
      const checked = this.confirm(entry, plan.swings, starts[plan.root]!.turns, options.boost);
      if (checked !== null) return checked;
    }
    return null;
  }

  /**
   * Time limit of an ace plan. A slow ship needs longer than `aceMaxSeconds` just to coast across, so for
   * it the limit is a multiple of that crossing time.
   */
  stageSeconds(w: number): number {
    const crossing = (2 * this.spec.radius) / (C_SU * tanh(w));
    return Math.max(parLimits(this.balance).aceMaxSeconds, TUNING.crossings * crossing);
  }

  simple(entry: TransitEntry, jitterMs: number, options: SimpleOptions = {}): SimplePlan | null {
    return drain(this.simpleSteps(entry, jitterMs, options));
  }

  /**
   * What a careful beginner can count on: see strategy.ts. The plan returned is the line flown when the
   * timing happens to be exact. `worstDw` is the gain when it is off by `jitterMs` in the worst way.
   */
  *simpleSteps(
    entry: TransitEntry,
    jitterMs: number,
    options: SimpleOptions = {},
  ): Steps<SimplePlan | null> {
    const limits = parLimits(this.balance);
    const { transit, run } = this.balance;
    const fuelPerTick = (transit.steerFuelPerSecond * this.stats.fuelUseMul) / TICK_HZ;
    // Turning back afterwards costs fuel, not the run. Only a tow would, so that is where it ends.
    const goal = { ...this.goal, exitBearings: [0], exitWindow: run.maxExitBearing };
    const jitter = Math.ceil((jitterMs / 1000) * TICK_HZ - 1e-9);
    const strategy = new SimpleStrategy(this.model, { goal, jitter, fuelPerTick });
    let swings = options.maxSwings ?? limits.simpleMaxSwings;
    let fuel = options.maxFuel ?? limits.simpleMaxFuel;
    let ship: Ship | null = this.model.shipFrom(this.launch(entry), blankShip());
    let worst: number | null = null;
    const slings: Swing[] = [];
    const turns: PlannedTurn[] = [];
    while (ship !== null) {
      const move: Move | null = yield* strategy.choose(ship, swings, fuel);
      if (move === null) return null;
      worst ??= move.worst;
      if (move.turn !== null) {
        turns.push({ after: ship.tick, ...move.turn });
        fuel -= move.turn.ticks * fuelPerTick;
      }
      if (move.swing === null) break;
      slings.push(move.swing);
      ship = strategy.after(ship, move);
      swings--;
    }
    const plan = this.confirm(entry, slings, turns);
    if (plan === null || worst === null) return null;
    return { plan, worstDw: this.goal.dockBody >= 0 ? plan.dw : worst - entry.w };
  }

  /** Lanes that a ship can coast through from end to end without a scratch. Checked in the real sim. */
  passThroughLanes(w: number): number[] {
    return drain(this.passThroughSteps(w));
  }

  *passThroughSteps(w: number): Steps<number[]> {
    const lanes: number[] = [];
    for (let lane = 0; lane < this.spec.entryLanes.length; lane++) {
      const s = this.launch({ lane, w });
      while (s.outcome === null && s.damageTaken === 0) {
        transitSim.step(s, NO_INPUT);
        if (s.tick % TUNING.sliceTicks === 0) yield;
      }
      this.coasted += s.tick;
      const safe = s.outcome === 'exited' || s.outcome === 'docked';
      if (safe && s.damageTaken === 0) lanes.push(lane);
    }
    return lanes;
  }

  /** False when a swing, or the flight right after it, ends in damage. */
  survives(from: Ship, swing: Swing): boolean {
    const m = this.tester;
    const end = m.coast(from, swing.press, swing.release);
    if (end === End.Hurt)
      return m.at.tick - from.tick > swing.release - from.tick + TUNING.calmTicks;
    if (end !== End.Engaged) return true;
    const ship = copyShip(blankShip(), m.at);
    m.swing(ship, m.holdBody, ship.tick + 1, swing.boost);
    return this.leavesWell(swing.release);
  }

  /** The same for letting go of the tether in `s` on tick `release`. */
  survivesRelease(s: TransitState, release: number): boolean {
    this.tester.swingFrom(s);
    return this.leavesWell(release);
  }

  private leavesWell(release: number): boolean {
    const m = this.tester;
    const i = release - m.holdTick - 1;
    if (i >= m.holdCount) return m.holdDocked;
    const ship = blankShip();
    if (i < 0 || m.letGo(i, ship) < 0) return false;
    return m.coast(ship) !== End.Hurt || m.at.tick - ship.tick > TUNING.calmTicks;
  }

  launch(entry: TransitEntry, boost = false): TransitState {
    const res = certifyResources(this.stats, boost);
    return transitSim.create(this.spec, entry, this.stats, res, this.balance);
  }

  /** The ship on entry: coasting on, or after a short turn. */
  private starts(entry: TransitEntry, options: SolveOptions): Start[] {
    const ship = this.model.shipFrom(this.launch(entry, options.boost), blankShip());
    const starts: Start[] = [{ ship, turns: [] }];
    if (options.steer === false) return starts;
    const { steerRate, steerMassK } = this.balance.transit;
    const rate = (steerRate * this.stats.steerRateMul) / (1 + steerMassK * entry.w);
    for (const steer of [1, -1] as const) {
      for (const angle of TUNING.nudges) {
        const ticks = Math.round((angle / rate) * TICK_HZ);
        const turned = copyShip(blankShip(), ship);
        if (!this.model.turn(turned, steer, ticks)) break;
        starts.push({ ship: turned, turns: [{ after: 0, steer, ticks }] });
      }
    }
    return starts;
  }

  /** Flies the plan in the real sim. Null when the sim disagrees with the search. */
  private confirm(
    entry: TransitEntry,
    swings: readonly Swing[],
    turns: readonly PlannedTurn[],
    boost = false,
  ): SolvedPlan | null {
    const lead = turns.find((t) => t.after === 0);
    const later = turns.filter((t) => t.after > 0);
    const slings = swings.map((s) => ({
      body: s.body,
      engageTick: s.press,
      releaseTick: s.release,
      ...(s.boost ? { boost: true } : {}),
    }));
    const plan: SolvedPlan = {
      lane: entry.lane,
      slings,
      wOut: 0,
      dw: 0,
      exitBearing: 0,
      damage: 0,
      loot: {},
      ticks: 0,
      ...(lead ? { lead: { steer: lead.steer, ticks: lead.ticks } } : {}),
      ...(later.length > 0 ? { turns: later } : {}),
    };
    const s = this.launch(entry, boost);
    flyPolicy(s, planFollower(plan));
    const wanted = this.goal.dockBody >= 0 ? 'docked' : 'exited';
    if (s.outcome !== wanted || s.damageTaken > 0) return null;
    plan.wOut = s.w;
    plan.dw = s.w - entry.w;
    plan.exitBearing = s.exitBearing;
    plan.damage = s.damageTaken;
    plan.ticks = s.tick;
    for (const kind of LOOT_KINDS) if (s.collected[kind] > 0) plan.loot[kind] = s.collected[kind];
    return plan;
  }
}

const LOOT_KINDS: readonly ResourceKind[] = ['fuel', 'snacks', 'scrap', 'exotic', 'boost', 'hull'];

/** Steps the sim with a policy until the stage ends. */
export function flyPolicy(
  s: TransitState,
  policy: TransitPolicy,
  maxTicks = TUNING.replayTicks,
): void {
  const input = { ...NO_INPUT };
  policy.reset(s);
  while (s.outcome === null && s.tick < maxTicks) {
    policy.act(s, input);
    transitSim.step(s, input);
  }
}

/** Plays a plan tick for tick. */
export function planFollower(plan: SolvedPlan): TransitPolicy {
  return {
    reset() {},
    act(s, out) {
      const tick = s.tick + 1;
      const sling = plan.slings.find((p) => tick >= p.engageTick && tick < p.releaseTick);
      out.anchor = sling !== undefined;
      out.steer = plan.lead !== undefined && tick <= plan.lead.ticks ? plan.lead.steer : 0;
      for (const t of plan.turns ?? []) {
        if (tick > t.after && tick <= t.after + t.ticks) out.steer = t.steer;
      }
      out.boost = sling?.boost === true && s.mode === ShipMode.Tethered && s.tSweep === 0;
    },
  };
}

/* ---------- the functions named in the brief ---------- */

export const findAce = (
  spec: SystemSpec,
  entry: TransitEntry,
  stats: ShipStats,
  balance: BalanceConfig,
  budgetTicks?: number,
  options: SolveOptions = {},
): SolvedPlan | null =>
  new SystemSolver(spec, stats, balance).ace(entry, { ...options, budget: budgetTicks });

export const findSimple = (
  spec: SystemSpec,
  entry: TransitEntry,
  stats: ShipStats,
  balance: BalanceConfig,
  jitterMs: number,
  options: SimpleOptions = {},
): SimplePlan | null => new SystemSolver(spec, stats, balance).simple(entry, jitterMs, options);

export const passThroughLanes = (
  spec: SystemSpec,
  w: number,
  stats: ShipStats,
  balance: BalanceConfig,
): number[] => new SystemSolver(spec, stats, balance).passThroughLanes(w);
