/** Helpers for the systems built around dead stars: pulsar, black hole, X-ray binary, supernova remnant. */
import type { Rng } from '@/contracts/core-api';
import type { ResourceKind } from '@/contracts/run';
import type {
  BodySpec,
  HazardSpec,
  PickupSpec,
  SpinCoupling,
  SystemSpec,
} from '@/contracts/system';
import type { TransitState } from '@/contracts/transit';
import { C_SU, SHIP_RADIUS_SU, TICK_HZ } from '@/contracts/units';
import { atan2, clamp, lerp, PI, sinh, tan, tanh } from '@/core';
import { transitSim } from '@/sim/transit';
import { aimBody, type Draft, laneTime, parEntryW, TABLES } from './kit';
import { addPickup, type Loot, lootBudget, sprinklePickups, trailSpots } from './pickups';
import { orbitBeta, radialExtent } from './rails';
import type { Range } from './tables';
import type { GenParams } from './types';

export type Spot = Pick<PickupSpec, 'body' | 'r' | 'angle0' | 'angVel'>;

const TUNING = {
  /** Free space around pickups, on top of the ship's own radius. */
  pickupRoom: 3,
  /** A coreward fuel line: first height, spacing, and how many places along it are tried. */
  line: { fromY: 14, step: 17, tries: 30 },
  /** Where the line runs beside its host, as a share of the host's anchor ring. */
  lineOffset: 0.65,
  /** And without a host: this share of the outer lane's offset. */
  bareLine: 0.9,
  ccwChance: 0.65,
  portTries: 5,
  /** Longest flight simulated here, in ticks. */
  maxTicks: 40_000,
  /** Rounding allowance when matching an orbit to a lane, su. */
  passSlack: 0.5,
  /** Softening length of a gravity well in horizon radii: too short to notice outside the horizon. */
  softShare: 0.1,
};

/** The value a share `t` of the way through a range. */
export const between = (range: Range, t: number): number => lerp(range[0], range[1], t);

/** Speed of a ship at par, in units of light speed. */
export const parBeta = (p: GenParams): number => tanh(parEntryW(p));

/** Distance of the two outer entry lanes from the centre. */
export const laneOffset = (d: Pick<Draft, 'radius'>): number => TABLES.stage.laneOffset * d.radius;

/**
 * Spin coupling strong enough that half a turn at distance `r`, in the spin sense and at par speed,
 * adds `gain` rapidity.
 */
export function spinCoupling(
  p: GenParams,
  o: { r: number; minRadius: number; zoneRadius: number; gain: number; sense: 1 | -1 },
): SpinCoupling {
  const depth = (o.zoneRadius - o.r) / (o.zoneRadius - o.minRadius);
  const halfTurn = (PI * o.r) / (C_SU * parBeta(p));
  return { zoneRadius: o.zoneRadius, rate: o.gain / (depth * halfTurn), sense: o.sense };
}

/**
 * Strength of a gravity well that bends a par-speed path passing at distance `b` by `angle`.
 * Impulse approximation: the sideways push over a straight pass is 2 mu / (b v).
 */
export function wellStrength(p: GenParams, b: number, angle: number, maxRadius: number): number {
  const inside = Math.sqrt(1 - (b / maxRadius) * (b / maxRadius));
  return (tan(angle) * b * C_SU * parBeta(p) * sinh(parEntryW(p))) / (2 * inside);
}
export const softening = (horizon: number): number => TUNING.softShare * horizon;

/* ---------- orbits ---------- */

/** Slows the whole system by one factor until `body` moves no faster than `cap`. Use it after sizeToPar. */
export function capSpeed(d: Draft, body: BodySpec, cap: number): void {
  const slow = Math.max(1, orbitBeta(body.orbit!) / cap);
  for (const b of d.bodies) if (b.orbit) b.orbit.period *= slow;
}

/**
 * Times a body so that a par ship in one of the outer lanes flies into its ring, on the side facing the
 * centre, so that the swing turns the ship inward. `lane` is -1 for port, +1 for starboard, `offset` how
 * far from the lane the body passes, in anchor rings.
 */
export function meetInLane(
  d: Draft,
  rng: Rng,
  body: BodySpec,
  lane: 1 | -1,
  offset: Range = TABLES.aim.offset,
): void {
  const { a } = body.orbit!;
  const x = lane * laneOffset(d);
  const target = clamp(x - lane * rng.range(...offset) * body.anchor!.ringRadius, -a, a);
  const y = -Math.sqrt(a * a - target * target);
  aimBody(body, atan2(y, target), laneTime(d, x, y));
}

/**
 * One planet for each outer lane: first the side where bodies fall toward the ship, a head-on swing,
 * then the side where they run coreward. The planet nearest to the lanes serves the first and is returned.
 */
export function meetInLanes(
  d: Draft,
  rng: Rng,
  planets: readonly BodySpec[],
  offset?: Range,
): BodySpec | undefined {
  const lane = laneOffset(d);
  const miss = (b: BodySpec) => Math.abs(b.orbit!.a - lane);
  const [first, second] = [...planets].sort((a, b) => miss(a) - miss(b));
  if (first) meetInLane(d, rng, first, d.dir > 0 ? -1 : 1, offset);
  if (second) meetInLane(d, rng, second, d.dir);
  return first;
}

/**
 * Flies a beginner's run at par speed: hold the anchor from the start, swing the first body in reach for
 * a quarter turn, let go and coast to the end. Without `swing` the ship only coasts.
 */
export function plainRun(
  spec: SystemSpec,
  p: GenParams,
  lane: number,
  swing: boolean,
): TransitState {
  const { ship, run } = p.balance;
  const entry = { lane, w: parEntryW(p) };
  const s = transitSim.create(spec, entry, ship, { ...run.start }, p.balance);
  let anchor = swing;
  for (let i = 0; i < TUNING.maxTicks && !s.outcome; i++) {
    if (s.tethers > 0 && s.tSweep >= PI / 2) anchor = false;
    transitSim.step(s, { anchor, steer: 0, boost: false });
  }
  return s;
}

/** What certification asks of a careful beginner in this stage: rapidity to gain in spite of sloppy timing. */
export function beginnerGain(p: GenParams): number {
  const { par, run } = p.balance;
  const room = (run.maxW - parEntryW(p)) / par.aceFactor;
  return par.simpleFactor * Math.min(p.dwPar * p.node.boostFactor, room);
}
/** Timing error of a careful beginner, in ticks. */
export const beginnerJitter = (p: GenParams): number =>
  Math.ceil((p.balance.par.simpleJitterMs / 1000) * TICK_HZ);

/**
 * Whether the port lane forgives a beginner's swing at par, and leaves a ship unharmed without input, shells
 * and their shove included. The lane check for all entry speeds follows in checkSystem.
 */
export const openPort = (spec: SystemSpec, p: GenParams): boolean =>
  plainRun(spec, p, 0, true).outcome === 'exited' && plainRun(spec, p, 0, false).damageTaken === 0;

/**
 * Draws a system again, a few times at most, until its port lane is the safe one and a beginner's swing
 * from there does not end in a crash. That lane is the default: systems that turn counter-clockwise send
 * their planets head-on at the ships in it.
 */
export function withOpenPort(rng: Rng, p: GenParams, draw: (rng: Rng) => SystemSpec): SystemSpec {
  let spec = draw(rng.fork(0));
  for (let i = 1; i < TUNING.portTries && !openPort(spec, p); i++) {
    spec = draw(rng.fork(i));
  }
  return spec;
}

/** Sense of the orbits. Most systems turn so that the port lane, the default one, meets bodies head-on. */
export const pickDir = (rng: Rng): 1 | -1 => (rng.chance(TUNING.ccwChance) ? 1 : -1);

/**
 * Moves the orbit nearest to the outer lanes until ships in them can catch its planet, as far as the
 * neighbouring rings allow. `orbits` and `rings` run inside out.
 */
export function shiftToLane(d: Draft, orbits: number[], rings: readonly number[], o: ShiftOpts) {
  const lane = laneOffset(d);
  let best = { i: -1, a: 0, move: Number.POSITIVE_INFINITY };
  orbits.forEach((a, i) => {
    const ring = rings[i]!;
    const lo = (i > 0 ? orbits[i - 1]! + rings[i - 1]! : o.inner) + o.minGap + ring;
    const hi =
      i + 1 < orbits.length ? orbits[i + 1]! - rings[i + 1]! - o.minGap - ring : o.outer - ring;
    const wanted = clamp(a, lane + o.reach[0] * ring, lane + o.reach[1] * ring);
    const reached = clamp(wanted, lo, hi);
    if (Math.abs(reached - wanted) > TUNING.passSlack) return;
    if (Math.abs(reached - a) < best.move) best = { i, a: reached, move: Math.abs(reached - a) };
  });
  if (best.i >= 0) orbits[best.i] = best.a;
}
interface ShiftOpts {
  /** Where the orbit should end up: distance outside the lane, in anchor rings. */
  reach: Range;
  inner: number;
  outer: number;
  minGap: number;
}

/** Side of the stage (+1 east, -1 west) where bodies run coreward. */
export const risingSide = (d: Draft): 1 | -1 => d.dir;

/* ---------- pickups ---------- */

/** True when no body ever comes near a circle of radius `r` around the origin. */
export function circleIsFree(d: Draft, r: number): boolean {
  if (r > d.radius - TABLES.stage.rimMargin) return false;
  return d.bodies.every((b) => {
    const { lo, hi } = radialExtent(d.bodies, b.id);
    const pad = b.radius + SHIP_RADIUS_SU + TUNING.pickupRoom;
    return b.collide === 'none' || r < lo - pad || r > hi + pad;
  });
}

/** Free places on a line running coreward, beside `host` on the side where bodies run coreward. */
export function corewardLine(d: Draft, count: number, host?: BodySpec): Spot[] {
  const { line } = TUNING;
  const reach = host ? radialExtent(d.bodies, host.id).hi : 0;
  const x = host
    ? reach + TUNING.lineOffset * (host.anchor?.ringRadius ?? 0)
    : TUNING.bareLine * laneOffset(d);
  return trailSpots(risingSide(d) * x, line.fromY, line.step, line.tries)
    .filter((s) => circleIsFree(d, s.r))
    .slice(0, count);
}

/** Free places on a straight line out from the origin along `bearing`. */
export function outwardLine(d: Draft, count: number, bearing: number, from: number): Spot[] {
  const { step, tries } = TUNING.line;
  return Array.from({ length: tries }, (_, i) => ({
    body: -1,
    r: from + i * step,
    angle0: PI / 2 - bearing,
    angVel: 0,
  }))
    .filter((s) => circleIsFree(d, s.r))
    .slice(0, count);
}

/** Splits `amount` over the given places. */
export function stock(d: Draft, kind: ResourceKind, amount: number, spots: readonly Spot[]): void {
  for (const spot of spots) addPickup(d, kind, amount / spots.length, spot);
}

/** How many pieces a kind's par budget makes. */
export const pieces = (budget: Loot, kind: ResourceKind, share = 1): number =>
  Math.max(1, Math.round((share * (budget[kind] ?? 0)) / TABLES.loot.piece[kind]));

/**
 * Tops up what the archetype has not placed by hand. The shared filler only gets the kinds it can put
 * around planets: its dive spots hug the central body, which here is a horizon or a neutron star.
 */
export function topUp(rng: Rng, d: Draft): void {
  const budget = lootBudget(d.p);
  const placed = (kind: ResourceKind) => d.pickups.some((k) => k.kind === kind);
  const planets = d.bodies.some((b) => b.kind === 'planet' && b.anchor);
  const left: Loot = {};
  for (const kind of ['fuel', 'scrap', 'snacks'] as const) {
    if (placed(kind) || !budget[kind]) continue;
    if (planets && kind !== 'snacks') left[kind] = budget[kind];
    else stock(d, kind, budget[kind], corewardLine(d, pieces(budget, kind), movers(rng, d)[0]));
  }
  // Counting hull as already wanted keeps the filler from adding a bonus one next to the horizon.
  sprinklePickups(rng, d, { ...left, hull: TABLES.loot.hull });
}

/** Moving bodies with an anchor, in random order. */
export const movers = (rng: Rng, d: Draft): BodySpec[] =>
  rng.shuffle(d.bodies.filter((b) => b.anchor && b.orbit && b.parent < 0));

/* ---------- hazards ---------- */

type Beam = Extract<HazardSpec, { kind: 'beam' }>;

export interface BeamOpts {
  body: number;
  halfWidth: number;
  innerRadius: number;
  length: number;
  angVel: number;
  phase0: number;
  stunSeconds: number;
}
/** The two opposite beams of a pulsar. `angVel` is signed: positive turns counter-clockwise. */
export const twinBeams = (o: BeamOpts): Beam => ({ kind: 'beam', count: 2, damage: 1, ...o });
