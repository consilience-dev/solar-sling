/** The fairness certificate of a system: 07-economy-and-difficulty.md section 5. */
import type { BalanceConfig, Certificate, MapNode, ShipStats, SystemSpec } from '@/contracts';
import { drain, type Steps } from './search';
import { beginnerNeed, type SimplePlan, type SolvedPlan, SystemSolver } from './solver';

const TUNING = {
  version: 1,
  /** Layouts tried before the archetype's fixed one is used. */
  maxAttempts: 20,
  /** Positions evaluated for the ace plan. The simple strategy has a fixed cost of the same order. */
  budget: 8_000_000,
  /**
   * Most positions evaluated before the simple plan is looked for, when a layout may be turned down. An ace
   * nearly always clears the gold line this soon, and beginners are what a layout fails on.
   */
  probe: 500_000,
  /** Most swings of the simple plan in the first layouts of a node: another layout is cheaper than a deep search. */
  quickSwings: 2,
  /** Layouts tried at most once there is one that fails only the beginner test, which is advice for now. */
  playableAttempts: 4,
  /** Most swings of the simple plan in any layout. */
  simpleSwings: 3,
  /** Layouts of a node that are only tried with `quickSwings`. */
  quickAttempts: 4,
  /** The home system is played from here, and so is any system without a safe lane. */
  centreLane: 1,
  /** Rounding allowed when a gain is compared with what is required. */
  gainSlack: 1e-6,
};

/** Certificate with the extra inputs of a solved plan. */
export interface SolvedCertificate extends Certificate {
  ace: SolvedPlan | null;
  simple: SolvedPlan | null;
  /** The lowest medal progress that the simple strategy is left with under any timing error tried. */
  simpleWorstDw: number;
  /** Not `ok`, but only because there is no simple plan. */
  failsBeginnersOnly: boolean;
}

export interface CertifyOptions {
  /** Positions evaluated at most for the ace plan. */
  budget?: number;
  /** MapNode.boostFactor: how much more than par this system is meant to offer. */
  boostFactor?: number;
  /** Entry lane of both plans. Default: the first lane that is safe to coast through. */
  lane?: number;
  seed?: number;
  /**
   * Spend little on a layout that is turned down: no search when no lane is safe, and the ace search stops
   * early when there is no simple plan. A certificate that is `ok` holds the same plans either way.
   */
  failFast?: boolean;
  /** Most swings of the simple plan. Default: 3. Never more than `par.simpleMaxSwings`. */
  simpleSwings?: number;
}

export function certify(
  spec: SystemSpec,
  wIn: number,
  stats: ShipStats,
  balance: BalanceConfig,
  options: CertifyOptions = {},
): SolvedCertificate {
  return drain(certifySteps(spec, wIn, stats, balance, options));
}

/** `certify` in slices of about half a millisecond, for callers that must stay responsive. */
export function* certifySteps(
  spec: SystemSpec,
  wIn: number,
  stats: ShipStats,
  balance: BalanceConfig,
  options: CertifyOptions = {},
): Steps<SolvedCertificate> {
  const solver = new SystemSolver(spec, stats, balance);
  const { par } = balance;
  const target = spec.dwPar * (options.boostFactor ?? 1);
  const medals = balance.medals;
  const docking = spec.dock !== null;
  // Where the stage is won by docking there is nothing to gain, so docking itself is the test.
  const aceNeed = docking ? -Infinity : medals.gold * target;
  const simpleNeed = docking ? -Infinity : beginnerNeed(balance, stats, target);
  const budget = options.budget ?? TUNING.budget;
  const reasons: string[] = [];

  const passThroughLanes = yield* solver.passThroughSteps(wIn);
  if (passThroughLanes.length === 0) reasons.push('no lane can be coasted through unharmed');
  // The default lane, which a ship with a poor approach is given (04-cruise section 4).
  const entry = { lane: options.lane ?? passThroughLanes[0] ?? TUNING.centreLane, w: wIn };

  const failFast = options.failFast === true;
  const hopeless = failFast && reasons.length > 0;
  const { seed } = options;
  const search = (most: number) => solver.aceSteps(entry, { budget: most, seed });
  let ace: SolvedPlan | null = null;
  let isProbe = failFast && !hopeless && budget > TUNING.probe;
  if (isProbe) {
    ace = yield* search(TUNING.probe);
    isProbe = isEnough(ace, aceNeed);
  }
  // Without a promising probe the full search decides.
  if (!isProbe && !hopeless) ace = yield* search(budget);
  if (hopeless) {
    // The reason is on the list already.
  } else if (ace === null)
    reasons.push(docking ? 'no way to dock unharmed' : 'no unharmed way out');
  else if (!isEnough(ace, aceNeed)) {
    reasons.push(
      `best gain ${show(ace.earned)} is below the ${show(aceNeed)} an ace must be offered`,
    );
  }

  // A layout that has failed already is not worth the slower search.
  let simple: SimplePlan | null = null;
  const suitsAce = reasons.length === 0;
  if (reasons.length === 0) {
    const most = Math.min(par.simpleMaxSwings, options.simpleSwings ?? TUNING.simpleSwings);
    const need = docking ? 0 : simpleNeed - TUNING.gainSlack;
    simple = yield* solver.simpleSteps(entry, par.simpleJitterMs, { need, maxSwings: most });
    if (simple === null) {
      const goal = docking ? 'docks' : `gains ${show(simpleNeed)}`;
      reasons.push(`no simple plan ${goal} with timing off by up to ${par.simpleJitterMs} ms`);
    }
  }
  if (isProbe && simple !== null) {
    // The same search again, but to the end: it repeats the probe and then goes on.
    const full: SolvedPlan | null = yield* search(budget);
    if (isEnough(full, aceNeed)) ace = full;
  }

  return {
    version: TUNING.version,
    wIn,
    ace,
    simple: simple?.plan ?? null,
    simpleWorstDw: simple?.worstDw ?? 0,
    simpleJitterMs: par.simpleJitterMs,
    passThroughLanes,
    ticksSearched: solver.ticksSearched,
    ok: reasons.length === 0,
    failsBeginnersOnly: suitsAce && simple === null,
    reasons,
  };
}

const isEnough = (plan: SolvedPlan | null, need: number): boolean =>
  plan !== null && plan.earned >= need - TUNING.gainSlack;

const show = (dw: number): string => dw.toFixed(3);

/* ---------- map nodes ---------- */

export interface CertifyContext {
  /** Par gain of the stage, without the node's boostFactor. */
  dwPar: number;
  exitBearings: number[];
  balance: BalanceConfig;
  /** The ship the guarantee is given for: no upgrades, so `balance.ship` plus the difficulty. */
  stats: ShipStats;
  /** Rapidity on entry. */
  wIn: number;
  /** Positions evaluated per attempt. */
  budget?: number;
  maxAttempts?: number;
}

/** Where systems come from. `src/gen/systems` provides both functions. */
export interface SystemSource {
  generate(node: MapNode, ctx: CertifyContext & { attempt: number }): SystemSpec;
  /** The archetype's fixed, hand-checked layout. */
  fallback(node: MapNode, ctx: CertifyContext & { attempt: number }): SystemSpec;
}

export interface CertifiedSystem {
  spec: SystemSpec;
  certificate: SolvedCertificate;
  /** Generated layouts tried, the accepted one included. */
  attempts: number;
  /** True when none of them passed and `spec` is the fixed layout. Its certificate may have ok = false. */
  usedFallback: boolean;
  /** Why each layout before this one was turned down, in order. */
  rejected: string[];
}

export const certifyNode = (
  node: MapNode,
  ctx: CertifyContext,
  source: SystemSource,
): CertifiedSystem => drain(certifyNodeSteps(node, ctx, source));

export function* certifyNodeSteps(
  node: MapNode,
  ctx: CertifyContext,
  source: SystemSource,
): Steps<CertifiedSystem> {
  const options: CertifyOptions = {
    budget: ctx.budget,
    boostFactor: node.boostFactor,
    // The home system is a scripted lesson that starts in the centre (06-galaxy section 5).
    lane: node.layer === 0 ? TUNING.centreLane : undefined,
  };
  const maxAttempts = ctx.maxAttempts ?? TUNING.maxAttempts;
  const rejected: string[] = [];
  let playable: { spec: SystemSpec; certificate: SolvedCertificate } | null = null;
  let attempt = 0;
  for (; attempt < maxAttempts; attempt++) {
    if (playable !== null && attempt >= TUNING.playableAttempts) break;
    const spec = source.generate(node, { ...ctx, attempt });
    yield;
    const certificate = yield* certifySteps(spec, ctx.wIn, ctx.stats, ctx.balance, {
      ...options,
      failFast: true,
      simpleSwings: attempt < TUNING.quickAttempts ? TUNING.quickSwings : undefined,
    });
    if (certificate.ok) {
      return { spec, certificate, attempts: attempt + 1, usedFallback: false, rejected };
    }
    // Fine for an expert, but without a proven line for a beginner: better than a fixed layout.
    if (certificate.failsBeginnersOnly) {
      playable ??= { spec, certificate };
    }
    rejected.push(certificate.reasons.join('; '));
  }
  if (playable !== null) {
    return { ...playable, attempts: attempt, usedFallback: false, rejected };
  }
  const spec = source.fallback(node, { ...ctx, attempt: maxAttempts });
  yield;
  const certificate = yield* certifySteps(spec, ctx.wIn, ctx.stats, ctx.balance, options);
  return { spec, certificate, attempts: maxAttempts, usedFallback: true, rejected };
}
