import type { BalanceConfig } from '@/contracts/balance';
import type {
  CruiseOutcome,
  CruiseResult,
  CruiseStart,
  CruiseState,
  LegSpec,
} from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import type { ResourceKind, Resources, ShipStats } from '@/contracts/run';
import { clamp, cos, sin } from '@/core/dmath';
import { mod } from '../mods';
import { type HazardTable, hazardTable } from './leg';

/** Values of `CruiseState.ringState`. */
export const RingState = { Pending: 0, Passed: 1, Missed: 2 } as const;

/** Values of `CruiseState.hazardFlag`. Anything but `Fresh` means the flyby or debris is used up. */
export const HazardFlag = {
  Fresh: 0,
  /** Flyby granted, or debris consumed. */
  Spent: 1,
  /** Rogue body was touched, so it can no longer grant a flyby. */
  Touched: 2,
} as const;

/** Where a rock stands with its near miss. */
export const Graze = {
  /** Not passed yet, or passed while the rock could not have hurt the ship. */
  None: 0,
  /** Judged once and for all: paid, or passed too wide. */
  Settled: 1,
  /** The ship has crossed the rock's plane and the two are still closing, so it may yet end in a hit. */
  Closing: 2,
} as const;

/** The heading never points further sideways than this z component allows (spec §3 step 2). */
export const MIN_HEADING_Z = 0.2;

const RESOURCE_KINDS: readonly ResourceKind[] = [
  'fuel',
  'snacks',
  'scrap',
  'exotic',
  'boost',
  'hull',
];
const OUTCOMES: readonly CruiseOutcome[] = ['arrived', 'destroyed', 'starved'];

/** Normalizes (x, y, z) into the heading and keeps it inside the forward cone. */
export function setHeading(s: CruiseState, x: number, y: number, z: number): void {
  const inv = 1 / Math.sqrt(x * x + y * y + z * z);
  s.nx = x * inv;
  s.ny = y * inv;
  s.nz = z * inv;
  if (s.nz < MIN_HEADING_Z) {
    const lateral = Math.sqrt(s.nx * s.nx + s.ny * s.ny);
    const scale = Math.sqrt(1 - MIN_HEADING_Z * MIN_HEADING_Z) / lateral;
    s.nx *= scale;
    s.ny *= scale;
    s.nz = MIN_HEADING_Z;
  }
}

/** The public state plus what only the sim needs. `clone` and `copyInto` carry every plain field along. */
export interface CruiseSimState extends CruiseState {
  /** Seconds of unbroken heavy steering, toward `flowBreakGrace`. */
  _heavySteer: number;
  /** Double Dodge: dodges in hand that do not start the cooldown, and seconds until they are back. */
  _spareDodges: number;
  _spareTimer: number;
  /** Seconds left of the surge after a boost. */
  _surge: number;
  /** Clean rings per destination, in leg order. `cleanRings` shows only the chosen or reached one. */
  _cleanRings: Uint8Array;
  /** One `Graze` value per hazard. */
  _grazed: Uint8Array;
  /** Speed gained by near misses on this leg so far. */
  _grazePaid: number;
  _hazards: HazardTable;
}

/** Turn rate at full stick, rad/s. Fast ships turn more slowly. */
export function fullTurnRate({ w, stats, balance }: CruiseState): number {
  const { steerRate, steerMassK } = balance.cruise;
  return (steerRate * stats.steerRateMul) / (1 + steerMassK * w);
}

/** How strong and how long the surge after a boost is. Optional in contracts v7, with these defaults. */
export function surgeOf({ cruise }: BalanceConfig): { strength: number; seconds: number } {
  const rules = cruise as typeof cruise & { boostSurge?: number; boostSurgeSeconds?: number };
  return { strength: rules.boostSurge ?? 0.6, seconds: rules.boostSurgeSeconds ?? 0.8 };
}

/**
 * How far a dash moves the ship in the next `dt` seconds, when `left` seconds of it remain. It launches at
 * twice its average speed and slows evenly to nothing, so it hits hard, lands softly, and still adds up to
 * exactly `dodgeDistance`.
 */
export function dashStep(left: number, dt: number, { cruise }: BalanceConfig): number {
  const { dodgeDistance, dodgeSeconds } = cruise;
  const before = Math.max(0, left) / dodgeSeconds;
  const after = Math.max(0, left - dt) / dodgeSeconds;
  return dodgeDistance * (before * before - after * after);
}

/** Writes yaw * right + pitch * up, the ship's own sideways axes, with right = (0,1,0) x n and up = n x right. */
export function sideways(s: CruiseState, yaw: number, pitch: number, out: Vec3): Vec3 {
  // The forward cone keeps the horizontal part of n above zero.
  const inv = 1 / Math.sqrt(s.nx * s.nx + s.nz * s.nz);
  const rx = s.nz * inv;
  const rz = -s.nx * inv;
  out.x = yaw * rx + pitch * s.ny * rz;
  out.y = pitch * (s.nz * rx - s.nx * rz);
  out.z = yaw * rz - pitch * s.ny * rx;
  return out;
}

export function create(
  leg: LegSpec,
  start: CruiseStart,
  stats: ShipStats,
  res: Resources,
  balance: BalanceConfig,
): CruiseState {
  let rings = 0;
  for (const destination of leg.destinations) rings += destination.rings.length / 3;
  const s: CruiseSimState = {
    tick: 0,
    t: 0,
    leg,
    stats,
    balance,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 0,
    nz: 1,
    w: clamp(start.w, balance.run.minW, balance.run.maxW),
    boostWasDown: false,
    dodgeWasDown: false,
    dodgeCooldown: 0,
    dodgeTimer: 0,
    dodgeX: 0,
    dodgeY: 0,
    dodgeZ: 0,
    ramTimer: 0,
    flowTimer: 0,
    flowActive: false,
    bestFlow: 0,
    _heavySteer: 0,
    _spareDodges: mod(stats, 'dodge2'),
    _spareTimer: 0,
    _surge: 0,
    _cleanRings: new Uint8Array(leg.destinations.length),
    _hazards: hazardTable(leg),
    _grazed: new Uint8Array(leg.hazards.length),
    _grazePaid: 0,
    yawRate: 0,
    pitchRate: 0,
    cleanRings: 0,
    demolished: 0,
    invuln: 0,
    heat: 0,
    bumpersLeft: stats.bumpers,
    res: { ...res },
    targetNode: start.targetNode,
    ringState: new Uint8Array(rings),
    pickupTaken: new Uint8Array(leg.pickups.length),
    hazardFlag: new Uint8Array(leg.hazards.length),
    pickupCount: 0,
    rationsUsed: 0,
    shipYears: 0,
    galaxyYears: 0,
    damageTaken: 0,
    collected: { fuel: 0, snacks: 0, scrap: 0, exotic: 0, boost: 0, hull: 0 },
    outcome: null,
    arrivedNode: -1,
    missDistance: 0,
    entryQuality: 0,
    towed: false,
    events: [],
  };
  setHeading(s, sin(start.bearing), 0, cos(start.bearing));
  return s;
}

export function clone(s: CruiseState): CruiseState {
  const copy: CruiseSimState = {
    ...(s as CruiseSimState),
    _cleanRings: (s as CruiseSimState)._cleanRings.slice(),
    _grazed: (s as CruiseSimState)._grazed.slice(),
    res: { ...s.res },
    collected: { ...s.collected },
    ringState: s.ringState.slice(),
    pickupTaken: s.pickupTaken.slice(),
    hazardFlag: s.hazardFlag.slice(),
    events: s.events.map((event) => ({ ...event })),
  };
  return copy;
}

/** Reuses the destination's array when the size matches, so bots can restore states without garbage. */
function copyBytes(dst: Uint8Array, src: Uint8Array): Uint8Array {
  if (dst.length !== src.length) return src.slice();
  dst.set(src);
  return dst;
}

export function copyInto(dst: CruiseState, src: CruiseState): void {
  if (dst === src) return;
  const { res, collected, ringState, pickupTaken, hazardFlag, events } = dst;
  const cleanRings = (dst as CruiseSimState)._cleanRings;
  const grazed = (dst as CruiseSimState)._grazed;
  Object.assign(dst, src);
  dst.res = Object.assign(res, src.res);
  dst.collected = Object.assign(collected, src.collected);
  (dst as CruiseSimState)._cleanRings = copyBytes(cleanRings, (src as CruiseSimState)._cleanRings);
  (dst as CruiseSimState)._grazed = copyBytes(grazed, (src as CruiseSimState)._grazed);
  dst.ringState = copyBytes(ringState, src.ringState);
  dst.pickupTaken = copyBytes(pickupTaken, src.pickupTaken);
  dst.hazardFlag = copyBytes(hazardFlag, src.hazardFlag);
  events.length = 0;
  for (const event of src.events) events.push({ ...event });
  dst.events = events;
}

export function result(s: CruiseState): CruiseResult {
  if (s.outcome === null) throw new Error('cruise result requested before the leg ended');
  return {
    outcome: s.outcome,
    nodeId: s.arrivedNode,
    w: s.w,
    res: { ...s.res },
    rationsUsed: s.rationsUsed,
    shipYears: s.shipYears,
    galaxyYears: s.galaxyYears,
    entryQuality: s.entryQuality,
    missDistance: s.missDistance,
    towed: s.towed,
    damageTaken: s.damageTaken,
    pickupCount: s.pickupCount,
    cleanRings: s.cleanRings,
    demolished: s.demolished,
    bestFlow: s.bestFlow,
    collected: { ...s.collected },
  };
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const view = new DataView(new ArrayBuffer(8));

function hashNumber(h: number, value: number): number {
  view.setFloat64(0, value);
  let next = h;
  for (let i = 0; i < 8; i++) next = Math.imul(next ^ view.getUint8(i), FNV_PRIME);
  return next;
}

function hashBytes(h: number, bytes: Uint8Array): number {
  let next = h;
  for (const byte of bytes) next = Math.imul(next ^ byte, FNV_PRIME);
  return next;
}

/** 32-bit FNV-1a over everything that changes during a leg, except the events of the last tick. */
export function hash(s: CruiseState): number {
  const numbers = [
    s.tick,
    s.t,
    s.x,
    s.y,
    s.z,
    s.nx,
    s.ny,
    s.nz,
    s.w,
    s.boostWasDown ? 1 : 0,
    s.dodgeWasDown ? 1 : 0,
    s.dodgeCooldown,
    s.dodgeTimer,
    s.dodgeX,
    s.dodgeY,
    s.dodgeZ,
    s.ramTimer,
    s.flowTimer,
    s.flowActive ? 1 : 0,
    s.bestFlow,
    (s as CruiseSimState)._heavySteer,
    (s as CruiseSimState)._surge,
    (s as CruiseSimState)._grazePaid,
    s.yawRate,
    s.pitchRate,
    s.cleanRings,
    s.demolished,
    s.pickupCount,
    s.invuln,
    s.heat,
    s.bumpersLeft,
    s.targetNode,
    s.rationsUsed,
    s.shipYears,
    s.galaxyYears,
    s.damageTaken,
    s.outcome === null ? -1 : OUTCOMES.indexOf(s.outcome),
    s.arrivedNode,
    s.missDistance,
    s.entryQuality,
    s.towed ? 1 : 0,
  ];
  // Only ships with the perk have any, so replays without it keep their hash.
  if (mod(s.stats, 'dodge2') > 0) {
    numbers.push((s as CruiseSimState)._spareDodges, (s as CruiseSimState)._spareTimer);
  }
  let h = FNV_OFFSET;
  for (const value of numbers) h = hashNumber(h, value);
  for (const kind of RESOURCE_KINDS) {
    h = hashNumber(h, s.res[kind]);
    h = hashNumber(h, s.collected[kind]);
  }
  h = hashBytes(h, (s as CruiseSimState)._cleanRings);
  h = hashBytes(h, (s as CruiseSimState)._grazed);
  h = hashBytes(h, s.ringState);
  h = hashBytes(h, s.pickupTaken);
  h = hashBytes(h, s.hazardFlag);
  return h >>> 0;
}
