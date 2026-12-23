/** Helpers for the systems built around dead stars: pulsar, black hole, X-ray binary, supernova remnant. */
import type { Rng } from '@/contracts/core-api';
import type { ResourceKind } from '@/contracts/run';
import type { BodySpec, HazardSpec, PickupSpec, SpinCoupling } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, clamp, lerp, PI, sinh, tan, tanh } from '@/core';
import { aimBody, circular, type Draft, parEntryW, parTime, TABLES } from './kit';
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
  /** How deep into its ring, from the surface out, a planet lets a ship in the lane pass. */
  passDepth: 0.45,
  /** Passing farther out than this share of the ring is too easy to miss. */
  ringEdge: 0.85,
  /** Rounding allowance when matching an orbit to a lane, su. */
  passSlack: 0.5,
  /** An orbit serves a lane from this share of the ring inside it up to this multiple of its offset. */
  laneBelow: 0.4,
  laneAbove: 1.35,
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

/** Two bodies circling their common centre of mass on opposite sides, so with one shared period. */
export function pairOrbits(
  separation: number,
  /** Share of the separation between the centre and the first body: its partner's share of the mass. */
  share: number,
  relBeta: number,
  angle: number,
  dir: 1 | -1,
) {
  return [
    circular(separation * share, relBeta * share, angle, dir),
    circular(separation * (1 - share), relBeta * (1 - share), angle + PI, dir),
  ] as const;
}

/**
 * Slows the whole system by one factor until `body` moves no faster than `cap`, and gives `partner`
 * the same period again. Call it after sizeToPar, which caps bodies one at a time.
 */
export function capPair(d: Draft, body: BodySpec, partner: BodySpec, cap: number): void {
  const orbit = body.orbit!;
  const shared = Math.max(orbit.period, partner.orbit!.period);
  orbit.period = shared;
  partner.orbit!.period = shared;
  const slow = Math.max(1, orbitBeta(orbit) / cap);
  for (const b of d.bodies) if (b.orbit) b.orbit.period *= slow;
}

/**
 * Where a body should be, and when, to meet a par ship in the outer lane on the side where bodies fall
 * toward the entry: a head-on pass, inside its anchor ring and clear of its surface. Null when its orbit
 * never comes that close to the lane.
 */
export function laneMeeting(d: Draft, body: BodySpec): { angle: number; t: number } | null {
  const lane = laneOffset(d);
  const { a } = body.orbit!;
  const surface = body.radius + SHIP_RADIUS_SU;
  const pass = surface + TUNING.passDepth * (body.anchor!.ringRadius - surface);
  // Always between the ship and the centre, so the swing turns the ship inward.
  const x = Math.min(a, lane - pass);
  if (lane - x > TUNING.ringEdge * body.anchor!.ringRadius) return null;
  const y = -Math.sqrt(a * a - x * x);
  return {
    angle: atan2(y, -d.dir * x),
    t: parTime(d.p, Math.sqrt(d.radius * d.radius - lane * lane) + y),
  };
}

/** Sends one of these bodies to meet a par ship in its lane. False when none can get there. */
export function meetInLane(d: Draft, bodies: readonly BodySpec[]): boolean {
  for (const body of bodies) {
    const meeting = laneMeeting(d, body);
    if (!meeting) continue;
    aimBody(body, meeting.angle, meeting.t);
    return true;
  }
  return false;
}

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
    const wanted = clamp(a, lane - TUNING.laneBelow * ring, lane * TUNING.laneAbove);
    const reached = clamp(wanted, lo, hi);
    if (Math.abs(reached - wanted) > TUNING.passSlack) return;
    if (Math.abs(reached - a) < best.move) best = { i, a: reached, move: Math.abs(reached - a) };
  });
  if (best.i >= 0) orbits[best.i] = best.a;
}
interface ShiftOpts {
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
