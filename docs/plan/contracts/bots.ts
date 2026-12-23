import type { CruiseInput, CruiseState } from './cruise';
import type { ResourceKind } from './run';
import type { TransitInput, TransitState } from './transit';

/** A controller that plays Transit. Used by solver bots, skill bots, the tutorial ghost and tests. */
export interface TransitPolicy {
  reset(s: TransitState): void;
  /** Write the input for the next tick into out. Must not mutate s. */
  act(s: TransitState, out: TransitInput): void;
}
export interface CruisePolicy {
  reset(s: CruiseState): void;
  act(s: CruiseState, out: CruiseInput): void;
}

/** One planned tether in a solver plan. */
export interface PlannedSling {
  body: number;
  /** Tick at which to press anchor. */
  engageTick: number;
  /** Tick at which to release. */
  releaseTick: number;
  /** Fire a boost charge during this sling (the solver's README defines the tick). Optional. */
  boost?: boolean;
  /** Optional (v7): reel input held during this sling, -1, 0 or +1. Absent = 0. */
  reel?: number;
}
export interface TransitPlan {
  lane: number;
  /** Optional opening steering correction before the first sling: hold `steer` (-1..1) for `ticks` ticks from entry. */
  lead?: { steer: number; ticks: number };
  /** Optional steering segments between slings: from `tick`, hold `steer` (-1..1) for `ticks` ticks. */
  turns?: Array<{ tick: number; steer: number; ticks: number }>;
  slings: PlannedSling[];
  /** Predicted results when executed exactly. */
  wOut: number;
  dw: number;
  exitBearing: number;
  damage: number;
  loot: Partial<Record<ResourceKind, number>>;
  ticks: number;
}

/**
 * Proof that a generated system is fair, produced by src/bots/certify.ts.
 * Requirements: 07-economy-and-difficulty.md §5.
 */
export interface Certificate {
  version: number;
  /** Entry rapidity the certificate was computed for. */
  wIn: number;
  /** Best plan found with zero damage and an exit bearing within reach of an onward edge, within par.aceMaxSwings and par.aceMaxSeconds, from the default lane. */
  ace: TransitPlan | null;
  /** The simple strategy's nominal plan: at most par.simpleMaxSwings swings, re-aimed after each swing, that still succeeds with +-jitter timing error (07-economy §5). */
  simple: TransitPlan | null;
  simpleJitterMs: number;
  /** Worst-case gain of the simple strategy over the jitter corners tested. Optional. */
  simpleWorstDw?: number;
  /** Lanes from which holding no input at all crosses the system without damage. */
  passThroughLanes: number[];
  /** Search effort spent (simulated ticks). */
  ticksSearched: number;
  ok: boolean;
  /** Human-readable reasons when ok = false. */
  reasons: string[];
}

/** A simulated player for balance runs. */
export interface SkillProfile {
  name: string;
  /** Standard deviation of press/release timing error, milliseconds. */
  timingSigmaMs: number;
  /** Probability per decision of choosing a random lesser plan. */
  blunderRate: number;
  /** 0..1: how much risk the bot accepts for extra gain. */
  greed: number;
  /** Fraction of approach rings the bot manages in Cruise, 0..1. */
  cruiseSkill: number;
}
