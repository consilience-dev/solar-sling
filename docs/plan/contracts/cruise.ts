import type { BalanceConfig } from './balance';
import type { GameEvent } from './events';
import type { RegionId } from './galaxy';
import type { ResourceKind, Resources, ShipStats } from './run';
import type { PaletteId, SkyPlace } from './system';

/** Cruise = the 3D flight between systems. Full semantics: 04-cruise-spec.md. Frame: +z coreward, see units.ts. */

export interface LegDestination {
  nodeId: number;
  /** Position on the far plane (z = LegSpec.length). */
  x: number;
  y: number;
  captureRadius: number;
  /** Centres of the approach rings, nearest first; ring radius is LegSpec.ringRadius. Flat array x,y,z per ring. */
  rings: number[];
  /** Optional (v7, CCR SKY-1): the sky of the system this destination leads to. */
  place?: SkyPlace;
}

export type CruiseHazard =
  /** Dust cloud: heat builds while inside (scaled by gamma^0.5 and stats.dustMul). */
  | { kind: 'dust'; x: number; y: number; z: number; radius: number; heatRate: number }
  /** Dense dark cloud: drag, dw/dt = -dragK inside. */
  | { kind: 'darkCloud'; x: number; y: number; z: number; radius: number; dragK: number }
  /** Rogue body. Touching it costs hull. Passing through its flyby ring (a disc facing -z at the body, annulus radius..flybyRadius) grants dw once. */
  | { kind: 'rogue'; x: number; y: number; z: number; radius: number; damage: number; flybyRadius: number; flybyDw: number; body: 'planet' | 'brownDwarf' | 'neutronStar'; vx?: number; vy?: number; vz?: number }
  /** Debris or rock: costs hull on contact. */
  /** vx, vy, vz (cu/s, optional): the hazard drifts in a straight line from its start position; position = start + v * t. */
  | { kind: 'debris'; x: number; y: number; z: number; radius: number; damage: number; vx?: number; vy?: number; vz?: number };

export interface CruisePickup {
  id: number;
  kind: ResourceKind;
  amount: number;
  x: number;
  y: number;
  z: number;
}

export interface NebulaSpec {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: 'emission' | 'reflection' | 'dark' | 'remnant' | 'planetary';
  palette: PaletteId;
  seed: number;
}

export interface CruiseBackdrop {
  regionFrom: RegionId;
  regionTo: RegionId;
  /** Galactocentric distance at the start and end of the leg, ly. Drives the galaxy sky. */
  radiusLyFrom: number;
  radiusLyTo: number;
  /** Lateral position on the map at start and end, -1..1. */
  lateralFrom: number;
  lateralTo: number;
  paletteFrom: PaletteId;
  paletteTo: PaletteId;
  /** Optional (v7, CCR SKY-1): the sky of the system the leg leaves. */
  placeFrom?: SkyPlace;
  /** 0..1 local star density (rises toward the core). */
  starDensity: number;
  nebulae: NebulaSpec[];
  seed: number;
}

/** A place on a leg (v7): something big to fly to, through or around. The view draws it from afar; the autopilot steers by its gap. */
export interface LegLandmark {
  kind: 'nebula' | 'asteroids' | 'rogue' | 'wreck' | 'pulsar';
  x: number;
  y: number;
  z: number;
  radius: number;
  /** The clear lane through or past the place, from a to b, at least 2.5 dodge distances wide (radius = half width). */
  gap: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; radius: number };
}

export interface LegSpec {
  version: number;
  seed: number;
  fromNode: number;
  /** Physical length, light-years. */
  legLy: number;
  /** Forward extent in cruise units (balance.cruise.legLengthCu). */
  length: number;
  /** Years of ship time per ration (from the GalaxyMap). */
  tauStarYears: number;
  ringRadius: number;
  /** Optional (v7): radius of the last approach ring of each destination; absent = ringRadius. */
  lastRingRadius?: number;
  /** Optional (v7): the leg's landmarks. Absent = none. */
  landmarks?: LegLandmark[];
  destinations: LegDestination[];
  hazards: CruiseHazard[];
  pickups: CruisePickup[];
  backdrop: CruiseBackdrop;
}

export interface CruiseInput {
  /** -1..1, +1 turns the heading toward +x. */
  yaw: number;
  /** -1..1, +1 turns the heading toward +y. */
  pitch: number;
  /** Fire a boost charge (edge-triggered). */
  boost: boolean;
  /** Dodge: a free sideways dash in the current (yaw, pitch) direction (edge-triggered; needs stick magnitude >= 0.3). Optional so older callers compile; absent = false. */
  dodge?: boolean;
}

export interface CruiseStart {
  /** Exit bearing of the previous Transit; initial heading = (sin b, 0, cos b). */
  bearing: number;
  w: number;
  /** Node id the player picked on the map (for HUD guidance), must be one of leg.destinations. */
  targetNode: number;
}

export type CruiseOutcome = 'arrived' | 'destroyed' | 'starved';

export interface CruiseState {
  tick: number;
  t: number;
  leg: LegSpec;
  stats: ShipStats;
  balance: BalanceConfig;

  x: number;
  y: number;
  z: number;
  /** Unit heading. */
  nx: number;
  ny: number;
  nz: number;
  /** Current turn rates (rad/s), eased toward the commanded rates (04-cruise-spec §3 step 2). */
  yawRate: number;
  pitchRate: number;
  w: number;

  boostWasDown: boolean;
  invuln: number;
  heat: number;
  bumpersLeft: number;

  /* dodge and flow (04-cruise-spec §3a) */
  dodgeWasDown: boolean;
  /** Seconds until the dodge is available again (0 = ready). */
  dodgeCooldown: number;
  /** Seconds of dash remaining (0 = not dashing). */
  dodgeTimer: number;
  /** Unit dash direction in world space (valid while dodgeTimer > 0). */
  dodgeX: number;
  dodgeY: number;
  dodgeZ: number;
  /** Seconds of ram protection remaining after a dodge starts. */
  ramTimer: number;
  /** Seconds of clean flying accumulated toward flow. */
  flowTimer: number;
  flowActive: boolean;
  /** Longest flow of the leg, seconds (for score and stats). */
  bestFlow: number;
  /** v7: counts only the rings of the chosen destination (CruiseStart.targetNode, or the destination finally reached), at most ringCount. */
  cleanRings: number;
  demolished: number;

  res: Resources;
  targetNode: number;
  /** One flag per ring, destinations concatenated in order: 0 pending, 1 passed, 2 missed. */
  ringState: Uint8Array;
  pickupTaken: Uint8Array;
  /** One flag per hazard: flyby granted or debris consumed. */
  hazardFlag: Uint8Array;

  rationsUsed: number;
  shipYears: number;
  galaxyYears: number;
  damageTaken: number;
  collected: Record<ResourceKind, number>;
  /** Number of pickups collected this leg (count, not amount). */
  pickupCount: number;

  outcome: CruiseOutcome | null;
  /** Filled on arrival. */
  arrivedNode: number;
  missDistance: number;
  entryQuality: number;
  towed: boolean;

  events: GameEvent[];
}

export interface CruiseResult {
  outcome: CruiseOutcome;
  nodeId: number;
  w: number;
  res: Resources;
  rationsUsed: number;
  shipYears: number;
  galaxyYears: number;
  entryQuality: number;
  missDistance: number;
  towed: boolean;
  damageTaken: number;
  collected: Record<ResourceKind, number>;
  pickupCount: number;
  /** v7: counts only the rings of the chosen destination (CruiseStart.targetNode, or the destination finally reached), at most ringCount. */
  cleanRings: number;
  demolished: number;
  bestFlow: number;
}

/** Exported by src/sim/cruise/index.ts (item C1). */
export interface CruiseSimApi {
  create(leg: LegSpec, start: CruiseStart, stats: ShipStats, res: Resources, balance: BalanceConfig): CruiseState;
  step(s: CruiseState, input: CruiseInput): void;
  clone(s: CruiseState): CruiseState;
  copyInto(dst: CruiseState, src: CruiseState): void;
  result(s: CruiseState): CruiseResult;
  hash(s: CruiseState): number;
}
