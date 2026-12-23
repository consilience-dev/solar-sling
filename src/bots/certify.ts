/** The fairness certificate of a system: 07-economy-and-difficulty.md section 5. */
import type { BalanceConfig, Certificate, MapNode, ShipStats, SystemSpec } from '@/contracts';
import { drain, type Steps } from './search';
import { type SimplePlan, type SolvedPlan, SystemSolver } from './solver';

const TUNING = {
  version: 1,
  /** Layouts tried before the archetype's fixed one is used. */
  maxAttempts: 20,
  /** Positions evaluated for the ace plan. The simple strategy has a fixed cost of the same order. */
  budget: 8_000_000,
  /** The home system is played from here, and so is any system without a safe lane. */
  centreLane: 1,
  /** Rounding allowed when a gain is compared with what is required. */
  gainSlack: 1e-6,
  /** Medal bars in units of par x boostFactor, for a balance without them. */
  medals: { bronze: 0.5, silver: 1, gold: 1.6 },
};

/** Certificate with the extra inputs of a solved plan. */
export interface SolvedCertificate extends Certificate {
  ace: SolvedPlan | null;
  simple: SolvedPlan | null;
  /** Medal progress of `simple` under the worst timing errors tried. */
  simpleWorstDw: number;
}

export interface CertifyOptions {
  /** Positions evaluated at most for the ace plan. */
  budget?: number;
  /** MapNode.boostFactor: how much more than par this system is meant to offer. */
  boostFactor?: number;
  /** Entry lane of both plans. Default: the first lane that is safe to coast through. */
  lane?: number;
  seed?: number;
  /** Skip the search for an ace plan when no lane is safe: the layout is turned down anyway. */
  failFast?: boolean;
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
  const medals = medalBars(balance);
  const docking = spec.dock !== null;
  // Where the stage is won by docking there is nothing to gain, so docking itself is the test.
  const aceNeed = docking ? -Infinity : medals.gold * target;
  const simpleNeed = docking ? -Infinity : medals.bronze * target;
  const budget = options.budget ?? TUNING.budget;
  const reasons: string[] = [];

  const passThroughLanes = yield* solver.passThroughSteps(wIn);
  if (passThroughLanes.length === 0) reasons.push('no lane can be coasted through unharmed');
  // The default lane, which a ship with a poor approach is given (04-cruise section 4).
  const entry = { lane: options.lane ?? passThroughLanes[0] ?? TUNING.centreLane, w: wIn };

  const hopeless = options.failFast === true && reasons.length > 0;
  const ace = hopeless ? null : yield* solver.aceSteps(entry, { budget, seed: options.seed });
  if (hopeless) {
    // The reason is on the list already.
  } else if (ace === null)
    reasons.push(docking ? 'no way to dock unharmed' : 'no unharmed way out');
  else if (ace.earned < aceNeed - TUNING.gainSlack) {
    reasons.push(
      `best gain ${show(ace.earned)} is below the ${show(aceNeed)} an ace must be offered`,
    );
  }

  // A layout that has failed already is not worth the slower search.
  let simple: SimplePlan | null = null;
  if (reasons.length === 0) {
    simple = yield* solver.simpleSteps(entry, par.simpleJitterMs);
    const within = `with timing off by up to ${par.simpleJitterMs} ms`;
    if (simple === null) reasons.push(`no simple plan survives ${within}`);
    else if (simple.worstDw < simpleNeed - TUNING.gainSlack) {
      reasons.push(`simple gain ${show(simple.worstDw)} ${within} is below ${show(simpleNeed)}`);
    }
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
    reasons,
  };
}

interface MedalBars {
  bronze: number;
  silver: number;
  gold: number;
}

/** Contracts v7 has the bars in the balance. Read them directly once it has landed. */
const medalBars = (balance: BalanceConfig): MedalBars =>
  (balance as { medals?: MedalBars }).medals ?? TUNING.medals;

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
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const spec = source.generate(node, { ...ctx, attempt });
    yield;
    const certificate = yield* certifySteps(spec, ctx.wIn, ctx.stats, ctx.balance, {
      ...options,
      failFast: true,
    });
    if (certificate.ok) {
      return { spec, certificate, attempts: attempt + 1, usedFallback: false, rejected };
    }
    rejected.push(certificate.reasons.join('; '));
  }
  const spec = source.fallback(node, { ...ctx, attempt: maxAttempts });
  yield;
  const certificate = yield* certifySteps(spec, ctx.wIn, ctx.stats, ctx.balance, options);
  return { spec, certificate, attempts: maxAttempts, usedFallback: true, rejected };
}
