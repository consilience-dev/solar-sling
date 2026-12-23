import type { BalanceConfig } from './balance';
import type { GameEvent } from './events';
import type { ResourceKind, Resources, ShipStats } from './run';
import type { SystemSpec } from './system';

/** Transit = the 2D slingshot stage. Full semantics: 03-transit-spec.md. */

export const ShipMode = { Free: 0, Tethered: 1, Dead: 2, Exited: 3, Docked: 4 } as const;
export type ShipMode = (typeof ShipMode)[keyof typeof ShipMode];

/** One tick of player input. */
export interface TransitInput {
  /** Hold to tether. */
  anchor: boolean;
  /** -1..1. +1 turns the velocity clockwise (toward +x when flying +y), -1 counter-clockwise. Costs fuel. */
  steer: number;
  /** Fire a boost charge (edge-triggered by the sim). */
  boost: boolean;
  /** While tethered: -1 lets line out, +1 reels in, on top of the automatic reel-in (03-transit-spec §6.3). Optional; absent = 0. */
  reel?: number;
}

export interface TransitEntry {
  /** Index into spec.entryLanes. */
  lane: number;
  /** Ship rapidity on entry. */
  w: number;
}

export type TransitOutcome = 'exited' | 'docked' | 'destroyed' | 'swallowed' | 'starved';

/**
 * Mutable simulation state. Plain data: clone() must be a deep copy of everything except
 * `spec`, `stats` and `balance`, which are shared immutable references.
 * Implementations may add private fields whose names start with `_`; clone/copyInto must handle them.
 */
export interface TransitState {
  tick: number;
  /** System time, seconds. */
  t: number;
  spec: SystemSpec;
  stats: ShipStats;
  balance: BalanceConfig;

  /* ship kinematics (system frame) */
  x: number;
  y: number;
  /** Proper velocity components (sinh w times direction). While tethered these hold the value the ship would have if released now. */
  px: number;
  py: number;
  /** Rapidity matching (px, py). */
  w: number;
  /** Direction of travel as a bearing (rad from +y, positive toward +x). */
  bearing: number;
  mode: ShipMode;

  /* tether (valid while mode = Tethered) */
  tBody: number;
  tRadius: number;
  /** Angle of the ship around the body, rad from +x. */
  tAngle: number;
  /** +1 counter-clockwise, -1 clockwise. */
  tDir: number;
  /** Rapidity in the body's frame. */
  tWRel: number;
  /** System-frame rapidity at engage (for the gain readout). */
  tWIn: number;
  /** Radians swept on the current body. Kept after a release and continued if the same body is grabbed again before the ship leaves its anchor ring (03-transit-spec §6.2). */
  tSweep: number;
  /** While Free: the body `tSweep` still belongs to, or -1. Set on release, cleared when the ship leaves that body's anchor ring. */
  sweepBody: number;
  /** Smallest tether radius reached on this visit to the body; wind-up only accrues below it. Reset with the sweep count. */
  visitMinR: number;
  /** Rapidity added by reeling in during the current tether (for the HUD and effects). */
  windUp: number;
  /** Pickup combo: pickups collected in the current chain, and seconds left to extend it. */
  combo: number;
  comboTimer: number;
  /** Medal measure: the sum over bodies of the best single swing gain on that body this stage, before any speed clamp. Never decreases. */
  dwEarned: number;
  /** Optional (v7): best single swing gain per body index this stage (dwEarned is its sum). The sim always fills and hashes it; optional so older fixtures compile. */
  bodyBest?: number[];

  /* latches and timers */
  anchorWasDown: boolean;
  /** True when the button has been held since outside every ring (auto-engage on ring entry). */
  anchorArmed: boolean;
  boostWasDown: boolean;
  /** Seconds remaining. */
  cooldown: number;
  invuln: number;
  stun: number;
  /** 0..1; reaching 1 costs a hull pip and resets to 0.5. */
  heat: number;
  bumpersLeft: number;
  /** Seconds accumulated inside the dock zone under the speed limit. */
  dockTimer: number;

  res: Resources;
  /** 1 when a pickup is collected. Indexed by PickupSpec.id. */
  pickupTaken: Uint8Array;
  /** 1 when a belt rock has been destroyed. Rocks of all 'belt' hazards concatenated in hazard order. */
  rockGone: Uint8Array;
  /** One flag per hazard (index = position in spec.hazards). shell: 1 once its kick has been applied. Others: unused (0). */
  hazardFlag: Uint8Array;

  /* stage accounting */
  /** Ship proper time elapsed, seconds of system time divided by gamma. */
  properSeconds: number;
  rationsUsed: number;
  damageTaken: number;
  tethers: number;
  bestSling: number;
  /** Sum of rapidity gained through slings and boosts (not net of losses). */
  dwGained: number;
  collected: Record<ResourceKind, number>;
  /** Tether releases graded 'perfect' this stage. */
  perfects: number;
  /** Number of pickups collected this stage (count, not amount). */
  pickupCount: number;

  outcome: TransitOutcome | null;
  /** Bearing at exit (valid when outcome = 'exited'). */
  exitBearing: number;

  /** Events emitted by the most recent step. */
  events: GameEvent[];
}

export interface BodyState {
  x: number;
  y: number;
  /** Velocity in beta units (su/s divided by C_SU). */
  vx: number;
  vy: number;
  /** Current collision radius (after pulsation). */
  radius: number;
}

export interface ReleasePreview {
  /** Rapidity after releasing now. */
  w: number;
  /** Change relative to the rapidity at engage. */
  dw: number;
  bearing: number;
  /** Best rapidity reachable anywhere on the current circle (for the quality grade and UI). */
  wBest: number;
  /** Bearing at which wBest occurs. */
  bearingBest: number;
}

export interface TransitResult {
  /** Sum of positive sling gains before any speed clamp (drives the stage medal). Optional so older fixtures compile. */
  dwEarned?: number;
  /** Largest pickup combo reached. Optional. */
  bestCombo?: number;
  outcome: TransitOutcome;
  w: number;
  exitBearing: number;
  res: Resources;
  rationsUsed: number;
  properSeconds: number;
  systemSeconds: number;
  damageTaken: number;
  tethers: number;
  bestSling: number;
  dwGained: number;
  collected: Record<ResourceKind, number>;
  perfects: number;
  pickupCount: number;
}

/** Exported by src/sim/transit/index.ts (item T1). */
export interface TransitSimApi {
  create(spec: SystemSpec, entry: TransitEntry, stats: ShipStats, res: Resources, balance: BalanceConfig): TransitState;
  /** Advance exactly one tick (DT). Mutates s. No-op once s.outcome is set. */
  step(s: TransitState, input: TransitInput): void;
  clone(s: TransitState): TransitState;
  copyInto(dst: TransitState, src: TransitState): void;
  /** Position and velocity of a body at system time t (pure function of spec and t). */
  bodyState(spec: SystemSpec, body: number, t: number, out: BodyState): BodyState;
  /** Position of a pickup at time t. out = [x, y]. */
  pickupPos(spec: SystemSpec, pickup: number, t: number, out: Float64Array): Float64Array;
  /**
   * Zero-input free-flight prediction from the current state. Writes (x, y) pairs every `strideTicks`
   * into out and returns the number of points. Stops at a collision or the rim. If tethered, predicts
   * the path after releasing now.
   */
  predict(s: TransitState, seconds: number, strideTicks: number, out: Float32Array): number;
  /** Fills out and returns true when tethered; returns false otherwise. */
  releasePreview(s: TransitState, out: ReleasePreview): boolean;
  result(s: TransitState): TransitResult;
  /** 32-bit hash of the numeric state, for determinism tests. */
  hash(s: TransitState): number;
}
