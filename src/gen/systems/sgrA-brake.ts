/**
 * The reference pilot for the finale, and with it the proof that the finale can always be won.
 *
 * It does what a good player does: pass the hole on the west side, hold on while its spin takes the
 * speed away, reel in to brake harder until it gets hot, let go when slow enough, turn toward where the
 * diner will be, and hold on to dock. Three choices decide the flight: how close to swing, whether to
 * reel in, and how slow to let go. The pilot tries them in
 * simulated flights before it moves, and then flies the best plan that works.
 */
import type { BalanceConfig } from '@/contracts/balance';
import type { TransitPolicy } from '@/contracts/bots';
import type { SystemSpec } from '@/contracts/system';
import type { BodyState, TransitInput, TransitState } from '@/contracts/transit';
import { ShipMode } from '@/contracts/transit';
import { C_SU, DT } from '@/contracts/units';
import { atan2, clamp, cos, hypot, sin, tanh, wrapPi } from '@/core';
import { subVel } from '@/core/lorentz';
import { transitSim } from '@/sim/transit';

/** Body ids, the same in every finale. S-stars follow. */
export const HOLE = 0;
export const DINER = 1;

const TUNING = {
  /** Swing radii to try, su. Closer brakes faster but is hotter, and inside 180 the hole pulls the ship in. */
  swing: { from: 149, to: 233, step: 6 },
  /** A slow ship has little to shed, so it swings wide. */
  slowSwing: { below: 1, from: 165, to: 237, step: 8 },
  /** Rapidity around the hole at which to let go. */
  letGo: { from: 0.28, to: 0.91, step: 0.035 },
  /**
   * How much closer than the swing radius to aim, su. With the first value the ship grabs the hole on
   * the way in. With the others it cuts through the flow and grabs on the way out, a third of a turn
   * further round: that is how it picks where around the hole it ends up when it is slow.
   */
  aimInside: [8, 30, 55],
  aimTolerance: 6,
  /**
   * Reeling in to `radius` brakes harder and burns. The pilot does it until the rapidity is within `until`
   * of letting go or the heat reaches `maxHeat`, and then lets the line out to the swing radius again.
   */
  dig: { radius: 135, until: 0.5, maxHeat: 0.75 },
  /** Reel input per su that the line is too long. */
  reelGain: 0.1,
  /** Let go this much before the anchor overheats, rad. The hole allows one full sweep per visit. */
  sweepMargin: 0.05,
  /** Assumed speed on the way to the diner, for leading the target. */
  cruiseBeta: 0.25,
  leadSteps: 4,
  steerGain: 8,
  /** Heading errors smaller than this are not worth the fuel, rad. */
  steerDeadZone: 0.01,
  /** Grab the diner once this far inside its ring and this far below its speed limit. */
  grabMargin: { distance: 1, beta: 0.005 },
  /** A plan has to dock within this many seconds, and with this much heat to spare. */
  maxSeconds: 75,
  maxHeat: 0.95,
  /** Find this many plans that work without stars, then see which survive the stars. Look for more only if none does. */
  batch: 24,
  /** Coprime with the number of plans, so that every stretch of the search covers the whole range. */
  searchStride: 397,
  /** What a plan costs, in seconds, for running hot and for each unit of fuel. */
  cost: { heat: 5, fuel: 0.15 },
};

export interface BrakePlan {
  /** Distance from the hole at which to grab it, su. */
  swingRadius: number;
  /** Let go when the rapidity around the hole has fallen to this. */
  letGoW: number;
  /** How much closer than the swing radius to aim, su. */
  aimInside: number;
  /** Grab when leaving the swing circle instead of when entering it. */
  late: boolean;
  /** Reel in toward the hole to brake harder. */
  dig: boolean;
}

const early = (swingRadius: number, letGoW: number, dig = true): BrakePlan => ({
  swingRadius,
  letGoW,
  aimInside: TUNING.aimInside[0]!,
  late: false,
  dig,
});
const late = (swingRadius: number, letGoW: number, aimInside: number, dig = true): BrakePlan => ({
  swingRadius,
  letGoW,
  aimInside,
  late: true,
  dig,
});

/**
 * A known good flight for each arrival rapidity, on the port, centre and starboard lane. The generator
 * keeps every S-star off these lines, so they work in every finale. The pilot's own search found them:
 * whoever changes the hole, the flow, the diner or the lanes has to find new ones.
 */
export const REFERENCE_PLANS: ReadonlyArray<{ w: number; lanes: readonly BrakePlan[] }> = [
  { w: 0.6, lanes: [early(189, 0.42), early(205, 0.385), early(205, 0.385)] },
  { w: 1.2, lanes: [early(173, 0.525), early(173, 0.49), early(167, 0.455)] },
  { w: 2, lanes: [late(221, 0.7, 30), early(185, 0.77), early(155, 0.595)] },
  { w: 2.6, lanes: [late(215, 0.665, 30), late(215, 0.665, 55), late(221, 0.735, 55)] },
  { w: 3, lanes: [late(215, 0.595, 55), late(215, 0.665, 30), late(215, 0.63, 55)] },
  { w: 3.3, lanes: [late(209, 0.595, 30), late(209, 0.63, 30), late(209, 0.63, 30)] },
  // The speed limit of the game.
  { w: 3.6, lanes: [late(203, 0.42, 30), late(203, 0.42, 55), late(209, 0.595, 55)] },
];

const LAST_RESORT: BrakePlan = {
  swingRadius: 165,
  letGoW: 0.5,
  aimInside: 8,
  late: false,
  dig: true,
};

interface Flight {
  plan: BrakePlan;
  braking: boolean;
  /** Still reeling in to brake harder. */
  digging: boolean;
}

const takeOff = (plan: BrakePlan): Flight => ({ plan, braking: true, digging: plan.dig });

const spot: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
const vel = { x: 0, y: 0 };
const relVel = { x: 0, y: 0 };

/** Turns toward a bearing, gently once the error is small. */
function steerTo(s: TransitState, bearing: number, out: TransitInput): void {
  const error = wrapPi(bearing - s.bearing);
  if (Math.abs(error) > TUNING.steerDeadZone) out.steer = clamp(error * TUNING.steerGain, -1, 1);
}

/** On the way in: line up to pass the hole on the west side, then grab it at the swing radius. */
function approach(s: TransitState, plan: BrakePlan, out: TransitInput): void {
  const distance = hypot(s.x, s.y);
  const inbound = s.x * s.px + s.y * s.py < 0;
  if (inbound ? !plan.late && distance <= plan.swingRadius : distance >= plan.swingRadius) {
    out.anchor = true;
    return;
  }
  if (distance <= plan.swingRadius) return;
  // How far west of the hole the current heading would pass it.
  const west = (s.y * s.px - s.x * s.py) / hypot(s.px, s.py);
  const off = west - (plan.swingRadius - plan.aimInside);
  if (Math.abs(off) > TUNING.aimTolerance) out.steer = off > 0 ? 1 : -1;
}

/** Around the hole. Returns false when it is time to go. */
function brake(s: TransitState, f: Flight, out: TransitInput): boolean {
  const { plan } = f;
  const { dig } = TUNING;
  if (s.heat > dig.maxHeat || s.tWRel < plan.letGoW + dig.until) f.digging = false;
  reelToward(s, f.digging ? Math.min(dig.radius, plan.swingRadius) : plan.swingRadius, out);
  out.anchor = s.tWRel > plan.letGoW && s.tSweep < s.stats.maxTetherAngle - TUNING.sweepMargin;
  return out.anchor;
}

/** On the way out: head for where the diner will be, and grab it if the speed is right. */
function dockAt(s: TransitState, out: TransitInput): void {
  const limit = s.spec.dock!;
  const { grabMargin, cruiseBeta, leadSteps } = TUNING;
  transitSim.bodyState(s.spec, DINER, s.t, spot);
  let distance = hypot(spot.x - s.x, spot.y - s.y);
  if (distance < limit.radius - grabMargin.distance) {
    out.anchor = relativeSpeed(s) < limit.maxRelBeta - grabMargin.beta;
    return;
  }
  for (let i = 0; i < leadSteps; i++) {
    transitSim.bodyState(s.spec, DINER, s.t + distance / (cruiseBeta * C_SU), spot);
    distance = hypot(spot.x - s.x, spot.y - s.y);
  }
  steerTo(s, atan2(spot.x - s.x, spot.y - s.y), out);
}

/** Speed relative to the body in `spot`. */
function relativeSpeed(s: TransitState): number {
  relVel.x = spot.vx;
  relVel.y = spot.vy;
  vel.x = tanh(s.w) * sin(s.bearing);
  vel.y = tanh(s.w) * cos(s.bearing);
  subVel(relVel, vel, vel);
  return hypot(vel.x, vel.y);
}

/** Reels toward a line of `radius`, and once there lets line out as fast as the tether reels in by itself. */
function reelToward(s: TransitState, radius: number, out: TransitInput): void {
  const { reelAuto, reelK } = s.balance.transit;
  out.reel = clamp((s.tRadius - radius) * TUNING.reelGain - reelAuto / reelK, -1, 1);
}

function control(s: TransitState, f: Flight, out: TransitInput): void {
  out.anchor = false;
  out.steer = 0;
  out.boost = false;
  out.reel = 0;
  const tethered = s.mode === ShipMode.Tethered;
  if (tethered && s.tBody !== HOLE) {
    out.anchor = true;
  } else if (!f.braking) {
    dockAt(s, out);
  } else if (tethered) {
    f.braking = brake(s, f, out);
  } else {
    approach(s, f.plan, out);
  }
}

/** Positions of a ship over time. */
export type Track = Array<{ t: number; x: number; y: number }>;

/**
 * Flies every reference plan and writes down where the ship was, every `stride` ticks. Once with the
 * usual tank and once with an empty one: that ship misses its first tick of steering, and close to the
 * hole a small difference grows.
 */
export function referenceTracks(spec: SystemSpec, balance: BalanceConfig, stride: number): Track[] {
  const { start } = balance.run;
  const tanks = [start.fuel, 0];
  return tanks.flatMap((fuel) =>
    REFERENCE_PLANS.flatMap(({ w, lanes }) =>
      lanes.map((plan, lane) => {
        const s = transitSim.create(spec, { lane, w }, balance.ship, { ...start, fuel }, balance);
        return trackOf(s, plan, stride);
      }),
    ),
  );
}

function trackOf(s: TransitState, plan: BrakePlan, stride: number): Track {
  const f = takeOff(plan);
  const input: TransitInput = { anchor: false, steer: 0, boost: false };
  const lastTick = Math.floor(TUNING.maxSeconds / DT);
  const track: Track = [];
  while (s.outcome === null && s.tick < lastTick) {
    if (s.tick % stride === 0) track.push({ t: s.t, x: s.x, y: s.y });
    control(s, f, input);
    transitSim.step(s, input);
  }
  return track;
}

interface Trial {
  plan: BrakePlan;
  cost: number;
}

/** Flies a plan from `start` to the end. Returns its cost, or null when it does not dock cleanly in time. */
function tryPlan(start: TransitState, plan: BrakePlan): number | null {
  const s = transitSim.clone(start);
  const f = takeOff(plan);
  const input: TransitInput = { anchor: false, steer: 0, boost: false };
  const lastTick = start.tick + Math.floor(TUNING.maxSeconds / DT);
  let heat = 0;
  while (s.outcome === null && s.tick < lastTick) {
    control(s, f, input);
    transitSim.step(s, input);
    heat = Math.max(heat, s.heat);
    if (heat > TUNING.maxHeat || s.damageTaken > start.damageTaken) return null;
  }
  if (s.outcome !== 'docked') return null;
  const fuel = start.res.fuel + s.collected.fuel - start.collected.fuel - s.res.fuel;
  return s.t - start.t + TUNING.cost.heat * heat + TUNING.cost.fuel * fuel;
}

/** Every plan worth trying, in an order that covers the whole range early. */
function allPlans(w: number): BrakePlan[] {
  const swing = w < TUNING.slowSwing.below ? TUNING.slowSwing : TUNING.swing;
  const { from, to, step } = TUNING.letGo;
  const list: BrakePlan[] = [];
  for (let swingRadius = swing.from; swingRadius <= swing.to; swingRadius += swing.step) {
    for (let letGoW = from; letGoW <= to; letGoW += step) {
      for (const aimInside of TUNING.aimInside) {
        const late = aimInside !== TUNING.aimInside[0];
        for (const dig of [true, false]) list.push({ swingRadius, letGoW, aimInside, late, dig });
      }
    }
  }
  return list.map((_, i) => list[(i * TUNING.searchStride) % list.length]!);
}

/** The same flight without S-stars, which are all that differs from one finale to the next. */
function withoutStars(s: TransitState): TransitState {
  const spec = { ...s.spec, bodies: s.spec.bodies.slice(0, DINER + 1) };
  return transitSim.create(spec, { lane: laneOf(s), w: s.w }, s.stats, s.res, s.balance);
}

export interface BrakePolicy extends TransitPolicy {
  /** The plan being flown, or null when no plan docks cleanly from here. */
  readonly plan: BrakePlan | null;
}

const laneOf = (s: TransitState): number =>
  Math.max(
    0,
    s.spec.entryLanes.findIndex((lane) => lane.offset === s.x),
  );

function nearestReference(s: TransitState): BrakePlan {
  let best = REFERENCE_PLANS[0]!;
  for (const r of REFERENCE_PLANS) if (Math.abs(r.w - s.w) < Math.abs(best.w - s.w)) best = r;
  return best.lanes[laneOf(s)]!;
}

/** What is known about one lane and arrival speed. */
interface Search {
  /** The entry state without stars. */
  bare: TransitState;
  left: BrakePlan[];
  /** Plans that work without stars, cheapest first within each batch. */
  works: Trial[];
}

/** Looks for the next batch of plans that work without stars. Returns false when there are none left. */
function searchOn(search: Search): boolean {
  const found: Trial[] = [];
  while (search.left.length > 0 && found.length < TUNING.batch) {
    const plan = search.left.shift()!;
    const cost = tryPlan(search.bare, plan);
    if (cost !== null) found.push({ plan, cost });
  }
  search.works.push(...found.sort((a, b) => a.cost - b.cost));
  return found.length > 0;
}

/**
 * Needs a state at the start of the finale. Keep one policy for many seeds: it remembers which plans
 * work for a lane and an arrival speed, and then only has to check them against the new stars.
 */
export function createBrakePolicy(): BrakePolicy {
  const known = new Map<string, Search>();
  const flight = takeOff(LAST_RESORT);
  let plan: BrakePlan | null = null;

  const findPlan = (s: TransitState): BrakePlan | null => {
    const key = JSON.stringify([s.x, s.w, s.res, s.stats]);
    let search = known.get(key);
    if (!search) {
      search = { bare: withoutStars(s), left: allPlans(s.w), works: [] };
      const reference = nearestReference(s);
      const cost = tryPlan(search.bare, reference);
      if (cost !== null) search.works.push({ plan: reference, cost });
      known.set(key, search);
    }
    for (let i = 0; i < search.works.length || searchOn(search); i++) {
      const { plan: candidate } = search.works[i]!;
      if (tryPlan(s, candidate) !== null) return candidate;
    }
    return null;
  };

  return {
    get plan() {
      return plan;
    },
    reset(s) {
      if (s.tick !== 0) throw new Error('the brake policy starts at the rim');
      plan = findPlan(s);
      // Without a clean plan, fly the usual line: a flawed try beats none.
      Object.assign(flight, takeOff(plan ?? LAST_RESORT));
    },
    act(s, out) {
      control(s, flight, out);
    },
  };
}
