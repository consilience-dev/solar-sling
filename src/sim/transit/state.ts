/** Creation, copying and hashing of the simulation state. */
import type {
  BalanceConfig,
  GameEvent,
  Resources,
  ShipStats,
  SystemSpec,
  TransitEntry,
  TransitOutcome,
  TransitResult,
  TransitState,
} from '@/contracts';
import { ShipMode } from '@/contracts';
import { clamp, sinh } from '@/core/dmath';
import { mod } from '../mods';
import { BODY_STRIDE, writeBodies } from './bodies';

const TUNING = {
  /** How far above the rim's southern edge the ship starts, su. */
  entryInset: 2,
};

/** TransitState plus the private fields. The README lists what each one is for. */
export interface SimState extends TransitState {
  /** Contracts v6: while Free, the body `tSweep` still counts for, or -1. Declared here until v6 lands. */
  sweepBody: number;
  /** Contracts v7: smallest radius reached on this visit, rapidity wound up on this tether, medal progress. */
  visitMinR: number;
  windUp: number;
  dwEarned: number;
  /** Contracts v7: per body, the best gain of one swing around it. `dwEarned` is the sum. */
  bodyBest: number[];
  /** Contracts v7: pickups in the current chain and seconds left to extend it. */
  combo: number;
  comboTimer: number;
  /** Body cache for time `t`, see bodies.ts for the layout. */
  _bodies: Float64Array;
  /** 1 once a flare event has hit. Events of all 'flare' hazards concatenated in hazard order. */
  _flareHit: Uint8Array;
  /** Per body: ticks spent in the open scoop window and the amount gained in it. */
  _scoopTicks: Float64Array;
  _scoopGain: Float64Array;
  /** The part of `windUp` that the `maxW` limit cut off. */
  _windCut: number;
  /** Perks: free bounces left, seconds of line pull left, and the ring being surfed with its deepest point. */
  _ricochets: number;
  _pullTimer: number;
  _surfBody: number;
  _surfDepth: number;
  /** Chain Lightning: catches in a row, and until when and from which body the next one counts. */
  _links: number;
  _linkUntil: number;
  _linkBody: number;
  /** Longest pickup chain so far. */
  _bestCombo: number;
  /** sinh of the rapidity floor and cap. */
  _pMin: number;
  _pMax: number;
}

const OUTCOMES: readonly TransitOutcome[] = [
  'exited',
  'docked',
  'destroyed',
  'swallowed',
  'starved',
];

const emptyResources = (): Resources => ({
  fuel: 0,
  snacks: 0,
  scrap: 0,
  exotic: 0,
  boost: 0,
  hull: 0,
});

/** Every state comes from this one literal, so all of them share a hidden class and `step` stays fast. */
function blank(spec: SystemSpec, stats: ShipStats, balance: BalanceConfig): SimState {
  let rocks = 0;
  let flares = 0;
  for (const h of spec.hazards) {
    if (h.kind === 'belt') rocks += h.rocks.length;
    if (h.kind === 'flare') flares += h.events.length;
  }
  const bodies = spec.bodies.length;
  return {
    tick: 0,
    t: 0,
    spec,
    stats,
    balance,
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    w: 0,
    bearing: 0,
    mode: ShipMode.Free,
    tBody: -1,
    tRadius: 0,
    tAngle: 0,
    tDir: 1,
    tWRel: 0,
    tWIn: 0,
    tSweep: 0,
    sweepBody: -1,
    visitMinR: 0,
    windUp: 0,
    dwEarned: 0,
    bodyBest: new Array<number>(bodies).fill(0),
    combo: 0,
    comboTimer: 0,
    anchorWasDown: false,
    anchorArmed: false,
    boostWasDown: false,
    cooldown: 0,
    invuln: 0,
    stun: 0,
    heat: 0,
    bumpersLeft: 0,
    dockTimer: 0,
    res: emptyResources(),
    pickupTaken: new Uint8Array(spec.pickups.length),
    rockGone: new Uint8Array(rocks),
    hazardFlag: new Uint8Array(spec.hazards.length),
    properSeconds: 0,
    rationsUsed: 0,
    damageTaken: 0,
    tethers: 0,
    bestSling: 0,
    dwGained: 0,
    collected: emptyResources(),
    perfects: 0,
    pickupCount: 0,
    outcome: null,
    exitBearing: 0,
    events: [],
    _bodies: new Float64Array(bodies * BODY_STRIDE),
    _flareHit: new Uint8Array(flares),
    _scoopTicks: new Float64Array(bodies),
    _scoopGain: new Float64Array(bodies),
    _windCut: 0,
    _ricochets: 0,
    _pullTimer: 0,
    _surfBody: -1,
    _surfDepth: 0,
    _links: 0,
    _linkUntil: 0,
    _linkBody: -1,
    _bestCombo: 0,
    _pMin: 0,
    _pMax: 0,
  };
}

export function create(
  spec: SystemSpec,
  entry: TransitEntry,
  stats: ShipStats,
  res: Resources,
  balance: BalanceConfig,
): TransitState {
  const lane = spec.entryLanes[entry.lane];
  if (lane === undefined) throw new Error(`transit: no entry lane ${entry.lane}`);
  const s = blank(spec, stats, balance);
  s._pMin = sinh(balance.run.minW);
  s._pMax = sinh(balance.run.maxW);
  s.x = lane.offset;
  s.y = -Math.sqrt(spec.radius * spec.radius - lane.offset * lane.offset) + TUNING.entryInset;
  s.w = clamp(entry.w, balance.run.minW, balance.run.maxW);
  s.py = clamp(sinh(s.w), s._pMin, s._pMax);
  s.bumpersLeft = stats.bumpers;
  s._ricochets = mod(stats, 'ricochet');
  s.res.fuel = clamp(res.fuel, 0, stats.maxFuel);
  // Not capped: a kiosk's doggy bag may hold more than the pantry, and it lasts until it is eaten.
  s.res.snacks = Math.max(0, res.snacks);
  s.res.scrap = res.scrap;
  s.res.exotic = res.exotic;
  s.res.boost = clamp(res.boost, 0, stats.maxBoost);
  s.res.hull = clamp(res.hull, 0, stats.maxHull);
  writeBodies(spec, 0, s._bodies);
  return s;
}

function copyResources(dst: Resources, src: Resources): void {
  dst.fuel = src.fuel;
  dst.snacks = src.snacks;
  dst.scrap = src.scrap;
  dst.exotic = src.exotic;
  dst.boost = src.boost;
  dst.hull = src.hull;
}

/** Copies in place when the sizes match, which they do whenever both states share a spec. */
function copyArray<T extends Uint8Array | Float64Array>(dst: T, src: T): T {
  if (dst.length !== src.length) return src.slice() as T;
  dst.set(src);
  return dst;
}

export function copyInto(target: TransitState, source: TransitState): void {
  const dst = target as SimState;
  const src = source as SimState;
  if (dst === src) return;
  dst.tick = src.tick;
  dst.t = src.t;
  dst.spec = src.spec;
  dst.stats = src.stats;
  dst.balance = src.balance;
  dst.x = src.x;
  dst.y = src.y;
  dst.px = src.px;
  dst.py = src.py;
  dst.w = src.w;
  dst.bearing = src.bearing;
  dst.mode = src.mode;
  dst.tBody = src.tBody;
  dst.tRadius = src.tRadius;
  dst.tAngle = src.tAngle;
  dst.tDir = src.tDir;
  dst.tWRel = src.tWRel;
  dst.tWIn = src.tWIn;
  dst.tSweep = src.tSweep;
  dst.sweepBody = src.sweepBody;
  dst.visitMinR = src.visitMinR;
  dst.windUp = src.windUp;
  dst.dwEarned = src.dwEarned;
  dst.bodyBest.length = src.bodyBest.length;
  for (let i = 0; i < src.bodyBest.length; i++) dst.bodyBest[i] = src.bodyBest[i]!;
  dst.combo = src.combo;
  dst.comboTimer = src.comboTimer;
  dst.anchorWasDown = src.anchorWasDown;
  dst.anchorArmed = src.anchorArmed;
  dst.boostWasDown = src.boostWasDown;
  dst.cooldown = src.cooldown;
  dst.invuln = src.invuln;
  dst.stun = src.stun;
  dst.heat = src.heat;
  dst.bumpersLeft = src.bumpersLeft;
  dst.dockTimer = src.dockTimer;
  copyResources(dst.res, src.res);
  dst.pickupTaken = copyArray(dst.pickupTaken, src.pickupTaken);
  dst.rockGone = copyArray(dst.rockGone, src.rockGone);
  dst.hazardFlag = copyArray(dst.hazardFlag, src.hazardFlag);
  dst.properSeconds = src.properSeconds;
  dst.rationsUsed = src.rationsUsed;
  dst.damageTaken = src.damageTaken;
  dst.tethers = src.tethers;
  dst.bestSling = src.bestSling;
  dst.dwGained = src.dwGained;
  copyResources(dst.collected, src.collected);
  dst.perfects = src.perfects;
  dst.pickupCount = src.pickupCount;
  dst.outcome = src.outcome;
  dst.exitBearing = src.exitBearing;
  // Events are never changed after they are emitted, so the objects themselves can be shared.
  dst.events.length = 0;
  for (const e of src.events) dst.events.push(e as GameEvent);
  dst._bodies = copyArray(dst._bodies, src._bodies);
  dst._flareHit = copyArray(dst._flareHit, src._flareHit);
  dst._scoopTicks = copyArray(dst._scoopTicks, src._scoopTicks);
  dst._scoopGain = copyArray(dst._scoopGain, src._scoopGain);
  dst._windCut = src._windCut;
  dst._ricochets = src._ricochets;
  dst._pullTimer = src._pullTimer;
  dst._surfBody = src._surfBody;
  dst._surfDepth = src._surfDepth;
  dst._links = src._links;
  dst._linkUntil = src._linkUntil;
  dst._linkBody = src._linkBody;
  dst._bestCombo = src._bestCombo;
  dst._pMin = src._pMin;
  dst._pMax = src._pMax;
}

export function clone(s: TransitState): TransitState {
  const copy = blank(s.spec, s.stats, s.balance);
  copyInto(copy, s);
  return copy;
}

export function result(
  state: TransitState,
): TransitResult & { dwEarned: number; bestCombo: number } {
  const s = state as SimState;
  if (s.outcome === null) throw new Error('transit: result() called before the stage ended');
  return {
    outcome: s.outcome,
    w: s.w,
    exitBearing: s.exitBearing,
    res: { ...s.res },
    rationsUsed: s.rationsUsed,
    properSeconds: s.properSeconds,
    systemSeconds: s.t,
    damageTaken: s.damageTaken,
    tethers: s.tethers,
    bestSling: s.bestSling,
    dwGained: s.dwGained,
    collected: { ...s.collected },
    perfects: s.perfects,
    pickupCount: s.pickupCount,
    dwEarned: s.dwEarned,
    bestCombo: s._bestCombo,
  };
}

const F64 = new Float64Array(1);
const U32 = new Uint32Array(F64.buffer);
const FNV_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function mix(h: number, value: number): number {
  F64[0] = value + 0; // turns -0 into 0
  return Math.imul(Math.imul(h ^ U32[0]!, FNV_PRIME) ^ U32[1]!, FNV_PRIME);
}

function mixAll(h: number, values: ArrayLike<number>): number {
  let out = h;
  for (let i = 0; i < values.length; i++) out = mix(out, values[i]!);
  return out;
}

const mixResources = (h: number, r: Resources): number =>
  mixAll(h, [r.fuel, r.snacks, r.scrap, r.exotic, r.boost, r.hull]);

/** 32-bit FNV-1a over the words of every mutable number in the state. Events are not included. */
export function hash(state: TransitState): number {
  const s = state as SimState;
  let h = mixAll(FNV_BASIS, [
    ...[s.tick, s.t, s.x, s.y, s.px, s.py, s.w, s.bearing, s.mode],
    ...[s.tBody, s.tRadius, s.tAngle, s.tDir, s.tWRel, s.tWIn, s.tSweep, s.sweepBody],
    ...[s.visitMinR, s.windUp, s.dwEarned, s._windCut, s.combo, s.comboTimer, s._bestCombo],
    ...[Number(s.anchorWasDown), Number(s.anchorArmed), Number(s.boostWasDown)],
    ...[s.cooldown, s.invuln, s.stun, s.heat, s.bumpersLeft, s.dockTimer],
    ...[s.properSeconds, s.rationsUsed, s.damageTaken, s.tethers, s.bestSling, s.dwGained],
    ...[s.perfects, s.pickupCount],
    ...[s.outcome === null ? -1 : OUTCOMES.indexOf(s.outcome), s.exitBearing],
  ]);
  h = mixResources(h, s.res);
  h = mixResources(h, s.collected);
  h = mixAll(h, s.bodyBest);
  h = mixAll(h, s.pickupTaken);
  h = mixAll(h, s.rockGone);
  h = mixAll(h, s.hazardFlag);
  h = mixAll(h, s._flareHit);
  h = mixAll(h, s._scoopTicks);
  h = mixAll(h, s._scoopGain);
  // Only ships with perks have mods, so replays without them keep their hash.
  if (s.stats.mods) {
    h = mixAll(h, [s._ricochets, s._pullTimer, s._surfBody, s._surfDepth]);
    h = mixAll(h, [s._links, s._linkUntil, s._linkBody]);
  }
  return h >>> 0;
}
