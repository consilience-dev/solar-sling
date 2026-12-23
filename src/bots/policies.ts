/** Simulated players: a planner's eye with human hands. */
import type {
  BalanceConfig,
  CruiseInput,
  CruisePolicy,
  CruiseState,
  GalaxyMap,
  GameEvent,
  MapEdge,
  Rng,
  ShipStats,
  SkillProfile,
  SystemSpec,
  TransitInput,
  TransitPolicy,
  TransitState,
} from '@/contracts';
import { ShipMode, TICK_HZ } from '@/contracts';
import { wrapPi } from '@/core/dmath';
import { type BrakePolicy, createBrakePolicy, DINER, HOLE } from '@/gen/systems/sgrA-brake';
import { createAutopilot } from '@/sim/cruise';
import { transitSim } from '@/sim/transit';
import { blankShip, copyShip, type Ship } from './model';
import { type Found, PlanSearch, type Reel, type Swing } from './search';
import { NO_INPUT, SystemSolver } from './solver';

export { planFollower } from './solver';

const TUNING = {
  /** Positions evaluated per decision. A decision is made on entry, on every grab and on every release. */
  thinkBudget: 60_000,
  /** A flawless player plans once and then follows the plan. */
  aceBudget: 1_500_000,
  /** Swings looked ahead per decision, and plans kept to choose from. */
  lookahead: 3,
  choices: 8,
  /** Swings per stage before the player heads for the exit. */
  maxSwings: 8,
  /** Where the goal is a ring to dock at, everybody thinks of one swing toward it and of grabbing it. */
  dockLookahead: 2,
  /**
   * When no way to the dock turns up, players who plan at least `dockLookahead` swings anyway look again,
   * one swing deeper and with this many times the budget. The others just grab the next ring.
   */
  dockEffort: 4,
  /** Course changes considered when coasting on, ticks of full steering. */
  steerTicks: [10, 22, 40, 70],
  /** Rapidity a plan must gain for every radian or so of steering it needs. */
  steerCost: 0.0004,
  /** Timing errors tried to judge how risky a plan is, in standard deviations. */
  riskSigmas: [-1.5, -0.75, 0.75, 1.5],
  /** Rapidity that a certain crash is worth to a player without greed. */
  riskCost: 1.2,
  /** Least time between looking at a new situation and acting on it, ticks. */
  reactionTicks: 3,
  /** Without a plan, look again after this many ticks. */
  retryTicks: 40,
};

/** SkillProfile plus how far a player thinks. B2 tunes these against the win-rate targets. */
export interface PlayerProfile extends SkillProfile {
  /** Works the reel. Default: true. */
  reels?: boolean;
  /** Swings planned ahead. */
  lookahead?: number;
  /** Chance per decision to see one swing further than `lookahead`. Default: 0. */
  foresight?: number;
  /** Swings per stage before the player heads for the exit. */
  maxSwings?: number;
}

export const PROFILES = {
  ace: {
    ...{ name: 'ace', timingSigmaMs: 0, blunderRate: 0, greed: 1, cruiseSkill: 1 },
    ...{ lookahead: 8, maxSwings: 8 },
  },
  expert: {
    ...{ name: 'expert', timingSigmaMs: 25, blunderRate: 0.02, greed: 0.7, cruiseSkill: 0.95 },
    ...{ lookahead: 3, maxSwings: 6 },
  },
  good: {
    ...{ name: 'good', timingSigmaMs: 45, blunderRate: 0.06, greed: 0.5, cruiseSkill: 0.85 },
    ...{ lookahead: 2, maxSwings: 5 },
  },
  average: {
    ...{ name: 'average', timingSigmaMs: 75, blunderRate: 0.14, greed: 0.45, cruiseSkill: 0.65 },
    ...{ reels: false, lookahead: 1, foresight: 0.5, maxSwings: 4 },
  },
  novice: {
    ...{ name: 'novice', timingSigmaMs: 120, blunderRate: 0.28, greed: 0.4, cruiseSkill: 0.4 },
    ...{ reels: false, lookahead: 1, maxSwings: 3 },
  },
} satisfies Record<string, PlayerProfile>;

export interface PlayerOptions {
  /** Positions evaluated per decision. */
  thinkBudget?: number;
  /** Reuse a solver of the same system, stats and balance, for speed. */
  solver?: SystemSolver;
  /** Reuse a braking pilot, for speed: it remembers what works in the finale. One flight at a time. */
  braking?: BrakePolicy;
}

interface Intent {
  steer: number;
  steerUntil: number;
  /** Next press and release, timing errors included. -1 = none. */
  press: number;
  release: number;
  boost: boolean;
  reel: Reel;
  /** Think again on this tick even if nothing has happened. */
  lookAgain: number;
  /** Swings after this one. Only flawless players trust a plan that far. */
  later: readonly Swing[];
}

const idle = (): Intent => ({
  steer: 0,
  steerUntil: -1,
  press: -1,
  release: -1,
  boost: false,
  reel: 0,
  lookAgain: Infinity,
  later: [],
});

/**
 * Plans from the state it sees, acts with a timing error on every press and release, and plans again
 * after every grab and every release.
 */
export function noisyPlayer(
  profile: PlayerProfile,
  rng: Rng,
  options: PlayerOptions = {},
): TransitPolicy {
  let solver: SystemSolver | null = options.solver ?? null;
  let intent = idle();
  let mode: number = ShipMode.Free;
  let decisions = 0;
  /** Swings looked ahead in this decision, and swings the player still wants to make. */
  let ahead = 0;
  let left = 0;
  const flawless = profile.timingSigmaMs === 0 && profile.blunderRate === 0;
  const budget = options.thinkBudget ?? (flawless ? TUNING.aceBudget : TUNING.thinkBudget);
  const maxSwings = profile.maxSwings ?? TUNING.maxSwings;
  const lookahead = profile.lookahead ?? TUNING.lookahead;
  const foresight = profile.foresight ?? 0;
  const sigma = (profile.timingSigmaMs / 1000) * TICK_HZ;
  const slip = () => (sigma > 0 ? Math.round(rng.normal(0, sigma)) : 0);

  function think(s: TransitState): void {
    solver = solverFor(solver, s.spec, s.stats, s.balance);
    decisions++;
    ahead = lookahead;
    if (foresight > 0 && rng.chance(foresight)) ahead++;
    left = Math.max(0, maxSwings - s.tethers);
    if (solver.goal.dockBody >= 0) {
      ahead = Math.max(ahead, TUNING.dockLookahead);
      left = Math.max(left, TUNING.dockLookahead);
    }
    intent = s.mode === ShipMode.Tethered ? aimRelease(solver, s) : planAhead(solver, s);
  }

  /** The finale is not about swings but about braking, which has a pilot of its own. */
  const braking = options.braking ?? createBrakePolicy();
  let brakes = false;
  const button = { down: false, wanted: false, since: 0 };

  /** Flies the finale like its reference pilot, with a hand on the button that is late by the player's error. */
  function brake(s: TransitState, out: TransitInput): void {
    braking.act(s, out);
    if (out.anchor !== button.wanted) {
      button.wanted = out.anchor;
      button.since = s.tick + Math.abs(slip());
    }
    if (s.tick >= button.since) button.down = button.wanted;
    out.anchor = button.down;
  }

  const docking = (sv: SystemSolver) => sv.goal.dockBody >= 0;

  function search(
    sv: SystemSolver,
    s: TransitState,
    maxSlings: number,
    run: (search: PlanSearch) => Found[],
  ): Found[] {
    const useBoost = s.res.boost >= 1;
    const limits = { budget, maxSlings, useBoost, seed: decisions, keep: TUNING.choices };
    // The line to a dock keeps its length, and speed is no help there: no need to think about the reel.
    const useReel = docking(sv) ? false : profile.reels;
    const plans = run(new PlanSearch(sv.model, sv.goal, { ...limits, useReel }));
    if (plans.length > 0 || !docking(sv) || lookahead < TUNING.dockLookahead) return plans;
    limits.budget *= TUNING.dockEffort;
    limits.maxSlings++;
    return run(new PlanSearch(sv.model, sv.goal, { ...limits, useReel }));
  }

  /** No way to the dock in sight: grab whatever comes next and look for one from there. */
  function grabNext(sv: SystemSolver, s: TransitState, ship: Ship): Intent {
    const { model } = sv;
    model.coast(ship);
    const next = { ...idle(), lookAgain: s.tick + TUNING.retryTicks };
    for (let i = 0; i < model.grabCount; i++) {
      const g = model.grabs[i]!;
      // Visit 0 after a swing is the ring just left.
      if (g.visit === 0 && s.tethers > 0) continue;
      next.press = Math.max(s.tick + TUNING.reactionTicks, g.tick + slip());
      next.release = Infinity;
      next.lookAgain = Math.max(next.lookAgain, next.press + TUNING.retryTicks);
      break;
    }
    return next;
  }

  /** On a tether only the moment to let go is open. */
  function aimRelease(sv: SystemSolver, s: TransitState): Intent {
    const plans = search(sv, s, Math.min(left, ahead - 1) + 1, (p) => p.runTethered(s));
    const next = idle();
    const chosen = choose(plans, (p) => holdRisk(sv, s, p));
    // Nothing good to let go for: hold on a little and look again before the tether overheats.
    if (chosen === null)
      return { ...next, release: Infinity, lookAgain: s.tick + TUNING.retryTicks };
    const release = chosen.swings[0]!.release + slip();
    const reel = chosen.swings[0]!.reel;
    return { ...next, reel, release: Math.max(s.tick + TUNING.reactionTicks, release) };
  }

  function planAhead(sv: SystemSolver, s: TransitState): Intent {
    const roots = steeringRoots(sv, s);
    const ships = roots.map((r) => r.ship);
    const plans = search(sv, s, Math.min(left, ahead), (p) => p.run(ships));
    for (const p of plans) p.value -= TUNING.steerCost * roots[p.root]!.ticks;
    plans.sort((a, b) => b.value - a.value);
    const next = idle();
    const lookAgain = s.tick + TUNING.retryTicks;
    const chosen = choose(plans, (p) => swingRisk(sv, roots[p.root]!.ship, p));
    if (chosen === null) return docking(sv) ? grabNext(sv, s, ships[0]!) : { ...next, lookAgain };
    const root = roots[chosen.root]!;
    next.steer = root.steer;
    next.steerUntil = s.tick + root.ticks;
    const swing = chosen.swings[0];
    if (swing === undefined) return next;
    if (flawless) return follow(next, chosen.swings);
    next.press = Math.max(s.tick + TUNING.reactionTicks, swing.press + slip());
    // Until the grab is made and looked at, the planned release is only a stopgap.
    next.release = Infinity;
    next.boost = swing.boost;
    next.reel = swing.reel;
    // A press that catches nothing is given up when the planned swing would be over.
    next.lookAgain = Math.max(next.press, swing.release);
    return next;
  }

  function follow(from: Intent, swings: readonly Swing[]): Intent {
    const [swing, ...later] = swings;
    if (swing === undefined)
      return { ...from, press: -1, release: -1, boost: false, reel: 0, later };
    const { press, release, boost, reel } = swing;
    return { ...from, press, release, boost, reel, later };
  }

  /** Usually the plan with the best mix of gain and safety, now and then any other one. */
  function choose(plans: readonly Found[], risk: (p: Found) => number): Found | null {
    if (plans.length === 0) return null;
    if (plans.length > 1 && rng.chance(profile.blunderRate)) {
      return plans[rng.int(1, plans.length - 1)]!;
    }
    if (sigma === 0) return plans[0]!;
    let best = plans[0]!;
    let bestScore = -Infinity;
    for (const p of plans) {
      const score = p.value - (1 - profile.greed) * TUNING.riskCost * risk(p);
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  /** Share of mistimed first swings that end in a crash. */
  function swingRisk(sv: SystemSolver, ship: Ship, plan: Found): number {
    const first = plan.swings[0];
    if (first === undefined) return 0;
    let crashes = 0;
    let trials = 0;
    for (const a of TUNING.riskSigmas) {
      for (const b of TUNING.riskSigmas) {
        const press = Math.max(ship.tick + 1, first.press + Math.round(a * sigma));
        const release = Math.max(press + 1, first.release + Math.round(b * sigma));
        trials++;
        if (!sv.survives(ship, { ...first, press, release })) crashes++;
      }
    }
    return crashes / trials;
  }

  function holdRisk(sv: SystemSolver, s: TransitState, plan: Found): number {
    let crashes = 0;
    for (const b of TUNING.riskSigmas) {
      const release = plan.swings[0]!.release + Math.round(b * sigma);
      if (!sv.survivesRelease(s, Math.max(s.tick + 1, release), plan.swings[0]!.reel)) crashes++;
    }
    return crashes / TUNING.riskSigmas.length;
  }

  return {
    reset(s) {
      intent = idle();
      mode = -1;
      decisions = 0;
      if (solver !== null && solver.spec !== s.spec) solver = null;
      brakes = isFinale(s.spec) && s.tick === 0;
      if (brakes) braking.reset(s);
      button.down = button.wanted = false;
    },
    act(s, out) {
      if (brakes) {
        brake(s, out);
        return;
      }
      const tick = s.tick + 1;
      if (s.mode !== mode || s.tick >= intent.lookAgain || s.events.some(isAccident)) {
        const grabbed = s.mode === ShipMode.Tethered && mode !== ShipMode.Tethered;
        const boost = grabbed && intent.boost && s.res.boost >= 1;
        const before = mode;
        mode = s.mode;
        if (flawless && before !== -1 && !s.events.some(isAccident)) {
          // Everything goes to plan. After a release the next swing is due.
          if (before === ShipMode.Tethered) intent = follow(intent, intent.later);
        } else if (boost) {
          // The charge goes off first. The release is aimed once its effect can be seen.
          intent = { ...idle(), release: Infinity, boost: true, lookAgain: s.tick + 2 };
        } else think(s);
      }
      out.steer = s.mode === ShipMode.Free && tick <= intent.steerUntil ? intent.steer : 0;
      out.reel = intent.reel;
      if (s.mode === ShipMode.Tethered) {
        out.anchor = tick < intent.release;
        out.boost = intent.boost && s.tSweep === 0;
      } else {
        out.anchor = intent.press >= 0 && tick >= intent.press && tick < intent.release;
        out.boost = false;
      }
    },
  };
}

/** The generated finale. Goes by the layout, because small docking fixtures carry the same archetype. */
const isFinale = (spec: SystemSpec): boolean =>
  spec.archetype === 'sgrA' && spec.bodies[HOLE]?.kind === 'blackHole' && spec.dock?.body === DINER;

/** A bounce or a stun changes the course, so the plan is worthless afterwards. */
const isAccident = (e: GameEvent): boolean => e.type === 'collision' || e.type === 'damage';

interface Root {
  ship: Ship;
  steer: number;
  ticks: number;
}

const scratchInput = { ...NO_INPUT };

/** Where the ship would be after coasting on or after a short turn, as far as that hurts nobody. */
function steeringRoots(solver: SystemSolver, s: TransitState): Root[] {
  const roots: Root[] = [{ ship: solver.model.shipFrom(s, blankShip()), steer: 0, ticks: 0 }];
  if (s.res.fuel <= 0 || s.stun > 0) return roots;
  const longest = TUNING.steerTicks[TUNING.steerTicks.length - 1]!;
  for (const steer of [1, -1]) {
    const trial = transitSim.clone(s);
    const damage = trial.damageTaken;
    scratchInput.steer = steer;
    for (let i = 1; i <= longest; i++) {
      transitSim.step(trial, scratchInput);
      if (trial.outcome !== null || trial.damageTaken > damage || trial.res.fuel <= 0) break;
      if (TUNING.steerTicks.includes(i)) {
        const ship = solver.model.shipFrom(trial, blankShip());
        roots.push({ ship: copyShip(blankShip(), ship), steer, ticks: i });
      }
    }
  }
  return roots;
}

function solverFor(
  known: SystemSolver | null,
  spec: SystemSpec,
  stats: ShipStats,
  balance: BalanceConfig,
): SystemSolver {
  const fits =
    known !== null && known.spec === spec && known.stats === stats && known.balance === balance;
  return fits ? known : new SystemSolver(spec, stats, balance);
}

/* ---------- Cruise ---------- */

const CRUISE_TUNING = {
  /** Worth of one step on the map's 1 to 5 scales, in units of par gain. */
  riskCost: 0.25,
  lootWorth: 0.1,
  /** Worth lost per radian that the ship has to turn to get there. */
  turnCost: 0.6,
  /** How late a pilot without any skill acts on what there is to see, ticks. Scales down with skill. */
  slowestReaction: 42,
  /** Moments per second in which a pilot without any skill looks away and lets the ship fly on. */
  lapsesPerSecond: 0.35,
  lapseTicks: [40, 100],
  /** Rings are told apart by their flat index in CruiseState.ringState. 0 = still ahead. */
  pending: 0,
};

/**
 * Flies the reference pilot with imperfect hands. The less skill, the later every input comes, dodges
 * included, and the more often the player looks away for a moment. On top of that every approach ring is
 * fumbled with probability 1 - cruiseSkill: the ship then coasts until that ring is behind it.
 */
export function cruisePlayer(
  profile: SkillProfile,
  rng: Rng,
  pilot = createAutopilot(),
): CruisePolicy {
  const clumsy = 1 - profile.cruiseSkill;
  const delay = Math.round(clumsy * CRUISE_TUNING.slowestReaction);
  const lapseChance = (clumsy * CRUISE_TUNING.lapsesPerSecond) / TICK_HZ;
  /** What the pilot wanted on the last `delay` ticks and on this one, oldest at `next`. */
  const wanted: CruiseInput[] = Array.from({ length: delay + 1 }, neutral);
  let next = 0;
  let decided = -1;
  let fumble = false;
  let awayUntil = -1;
  return {
    reset(s) {
      decided = -1;
      fumble = false;
      awayUntil = -1;
      next = 0;
      for (const input of wanted) Object.assign(input, neutral());
      pilot.reset(s);
    },
    act(s, out) {
      const ring = nextRing(s);
      if (ring !== decided) {
        decided = ring;
        fumble = ring >= 0 && !rng.chance(profile.cruiseSkill);
      }
      const slot = Object.assign(wanted[next]!, neutral());
      pilot.act(s, slot);
      next = (next + 1) % wanted.length;
      Object.assign(out, wanted[next]!);
      if (s.tick >= awayUntil && lapseChance > 0 && rng.chance(lapseChance)) {
        const [shortest, longest] = CRUISE_TUNING.lapseTicks;
        awayUntil = s.tick + rng.int(shortest!, longest!);
      }
      if (fumble || s.tick < awayUntil) {
        out.yaw = 0;
        out.pitch = 0;
        out.dodge = false;
      }
    },
  };
}

const neutral = (): CruiseInput => ({ yaw: 0, pitch: 0, boost: false, dodge: false });

/**
 * Picks the next system from those that can be reached: speed on offer, less the risk that this player is
 * not willing to take, less the turn it takes to get there. Leave closed nodes out of `edges`.
 */
export function chooseTarget(
  map: GalaxyMap,
  edges: readonly MapEdge[],
  bearing: number,
  profile: SkillProfile,
): number {
  let best = -1;
  let bestWorth = -Infinity;
  for (const edge of edges) {
    const node = map.nodes[edge.to];
    if (node === undefined) continue;
    const { risk, loot } = node.preview;
    const worth =
      node.boostFactor -
      (1 - profile.greed) * CRUISE_TUNING.riskCost * (risk - 1) +
      CRUISE_TUNING.lootWorth * loot.length -
      CRUISE_TUNING.turnCost * Math.abs(wrapPi(edge.bearing - bearing));
    if (worth > bestWorth) {
      bestWorth = worth;
      best = edge.to;
    }
  }
  return best;
}

/** Flat index of the next ring of the target, or -1 when none is left. */
function nextRing(s: CruiseState): number {
  let first = 0;
  for (const d of s.leg.destinations) {
    const count = d.rings.length / 3;
    if (d.nodeId === s.targetNode) {
      for (let i = 0; i < count; i++) {
        if (s.ringState[first + i] === CRUISE_TUNING.pending) return first + i;
      }
      return -1;
    }
    first += count;
  }
  return -1;
}
