import type { CruisePolicy } from '@/contracts/bots';
import type { CruiseInput, CruiseState } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import { SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, sin, TAU } from '@/core/dmath';
import { alongLane, distanceToLane } from './lane';
import { type Hazard, type Landmark, type Leg, ringRadiusOf } from './leg';
import { type Aim, hazardsAhead, isLaneTooHot, type Rollout, rollOut, speedOf } from './rollout';
import { type CruiseSimState, RingState } from './state';

const TUNING = {
  /** Steering per radian of heading error, before clamping to full deflection. */
  gain: 5,
  /** Start correcting when the predicted miss exceeds this fraction of the ring (or capture) radius. */
  startMiss: 0.6,
  /** Keep correcting until the predicted miss is below this fraction. */
  stopMiss: 0.1,
  /** A rescue dodge starts this many dash durations before the ring plane. */
  dodgeLead: 1.5,
  /** Ticks between two looks ahead. */
  lookEvery: 6,
  /** Courses tried around the direct one when something is in the way: angles (rad) times directions. */
  fan: [0.1, 0.22, 0.4, 0.65, 0.95],
  fanDirections: 8,
  /** A new course must beat the old one by this much, so that the pilot does not dither. */
  loyalty: 4,
  /** If even the best course hits something within this many seconds, consider a dodge. */
  dodgeAlarm: 1,
  /** While in a lane, aim this many seconds ahead along it. */
  laneLead: 1.6,
  /** Share of the lane's half width that counts as on course. */
  laneFit: 0.5,
  /** Share of the pickup reach that counts as on course for a prize. */
  prizeFit: 0.5,
  /** Steepest way to or from a prize, as sideways distance per distance ahead. */
  prizeSlope: 0.7,
};

export interface AutopilotOptions {
  /** Also go for the exotic matter of the leg, where the way there and on to the next ring allows it. */
  takesPrizes?: boolean;
}

/**
 * Reference pilot and fairness test for legs: a leg is fair if this pilot crosses it unharmed. It aims at the
 * next pending ring of the target destination, or at the destination once the rings are behind, and takes
 * the marked gap through any landmark on the way, unless the dust in it would cost hull. Several times a second
 * it looks ahead. If its course would hit something, it flies the best of a fan of other courses, and dodges
 * when turning is too late. With `takesPrizes` it shows whether a prize can be had unharmed.
 * One instance flies one ship at a time, because it remembers what it is doing.
 */
export function createAutopilot({ takesPrizes = false }: AutopilotOptions = {}): CruisePolicy {
  let correcting = false;
  let isAvoiding = false;
  let nextLook = 0;
  let landmark: Landmark | null = null;
  const passed = new Set<Landmark>();
  const evasion: Vec3 = vec();
  const course: Vec3 = vec();
  const best: Vec3 = vec();
  const nearby: Hazard[] = [];
  const trial: Rollout = { cost: 0, hitTime: Infinity };

  function reset(): void {
    correcting = false;
    isAvoiding = false;
    nextLook = 0;
    landmark = null;
    passed.clear();
  }

  /** The landmark whose gap to take now: the first one ahead that the way to `goal` runs through. */
  function chooseLandmark(s: CruiseState, goal: Aim): void {
    if (landmark && s.z >= landmark.gap.bz) {
      passed.add(landmark);
      landmark = null;
    }
    const { landmarks } = s.leg as Leg;
    if (landmark && !leadsTo(landmark, goal)) landmark = null;
    if (landmark || !landmarks) return;
    for (const candidate of landmarks) {
      if (passed.has(candidate) || s.z >= candidate.gap.bz) continue;
      if (landmark && candidate.gap.az >= landmark.gap.az) continue;
      if (!leadsTo(candidate, goal)) continue;
      if (runsThrough(s, goal, candidate) && !isLaneTooHot(s, candidate.gap)) landmark = candidate;
    }
  }

  function aimFor(s: CruiseState): Aim {
    const ring = findGoal(s);
    const goal = (takesPrizes && findPrize(s, ring)) || ring;
    chooseLandmark(s, goal);
    if (!landmark) return goal;
    const { gap } = landmark;
    const radius = gap.radius * TUNING.laneFit;
    if (s.z < gap.az && distanceToLane(gap, s.x, s.y, s.z) > gap.radius) {
      return { x: gap.ax, y: gap.ay, z: gap.az, radius, isRing: false };
    }
    const dx = gap.bx - gap.ax;
    const dy = gap.by - gap.ay;
    const dz = gap.bz - gap.az;
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const lead = (speedOf(s) * TUNING.laneLead) / length;
    const f = Math.min(1, alongLane(gap, s.x, s.y, s.z) + lead);
    return {
      x: gap.ax + f * dx,
      y: gap.ay + f * dy,
      z: gap.az + f * dz,
      radius,
      isRing: false,
    };
  }

  /** Looks ahead and decides whether to leave the direct course. Returns true if it dodges. */
  function look(s: CruiseSimState, aim: Aim, out: CruiseInput): boolean {
    hazardsAhead(s, nearby);
    const wasAvoiding = isAvoiding;
    isAvoiding = false;
    if (nearby.length === 0) return false;

    towards(s, aim, course);
    // What the ship does if nothing special happens: hold its heading, or turn to the aim.
    if (correcting) set(best, course.x, course.y, course.z);
    else set(best, s.nx, s.ny, s.nz);
    rollOut(s, nearby, aim, best, null, trial);
    if (trial.hitTime === Infinity) return false;

    let { cost, hitTime } = trial;
    const consider = (x: number, y: number, z: number, bonus: number) => {
      set(evasion2, x, y, z);
      rollOut(s, nearby, aim, evasion2, null, trial);
      if (trial.cost - bonus >= cost) return;
      cost = trial.cost - bonus;
      hitTime = trial.hitTime;
      set(best, x, y, z);
    };
    const { x, y, z } = course;
    consider(x, y, z, 0);
    if (wasAvoiding) consider(evasion.x, evasion.y, evasion.z, TUNING.loyalty);
    const across = 1 / Math.sqrt(x * x + z * z);
    for (const angle of TUNING.fan) {
      for (let i = 0; i < TUNING.fanDirections; i++) {
        const around = (TAU * i) / TUNING.fanDirections;
        const right = sin(angle) * cos(around) * across;
        const up = sin(angle) * sin(around) * across;
        const ahead = cos(angle);
        // right = (z, 0, -x) and up = course x right, both scaled by `across`.
        const cz = z * ahead - x * right - y * z * up;
        if (cz <= 0) continue;
        consider(x * ahead + z * right - x * y * up, y * ahead + (x * x + z * z) * up, cz, 0);
      }
    }
    set(evasion, best.x, best.y, best.z);
    isAvoiding = true;
    if (hitTime > TUNING.dodgeAlarm || s.dodgeCooldown > 0 || s.dodgeTimer > 0) return false;
    return dodge(s, aim, hitTime, cost, out);
  }

  function dodge(
    s: CruiseSimState,
    aim: Aim,
    hitTime: number,
    steerCost: number,
    out: CruiseInput,
  ): boolean {
    let cost = steerCost;
    let isBetter = false;
    const inv = 1 / Math.sqrt(s.nx * s.nx + s.nz * s.nz);
    const rx = s.nz * inv;
    const rz = -s.nx * inv;
    for (let i = 0; i < TUNING.fanDirections; i++) {
      const around = (TAU * i) / TUNING.fanDirections;
      const yaw = cos(around);
      const pitch = sin(around);
      set(
        evasion2,
        yaw * rx + pitch * s.ny * rz,
        pitch * (s.nz * rx - s.nx * rz),
        yaw * rz - pitch * s.ny * rx,
      );
      rollOut(s, nearby, aim, evasion, evasion2, trial);
      if (trial.hitTime <= hitTime || trial.cost >= cost) continue;
      cost = trial.cost;
      isBetter = true;
      out.yaw = yaw;
      out.pitch = pitch;
    }
    return isBetter;
  }

  function act(state: CruiseState, out: CruiseInput): void {
    const s = state as CruiseSimState;
    out.yaw = 0;
    out.pitch = 0;
    out.boost = false;
    out.dodge = false;
    const aim = aimFor(s);
    if (s.tick >= nextLook) {
      nextLook = s.tick + TUNING.lookEvery;
      if (look(s, aim, out)) {
        out.dodge = true;
        return;
      }
    }

    if (isAvoiding) {
      steerAlong(s, evasion, out);
      correcting = true;
      return;
    }
    const distance = towards(s, aim, course);
    if (distance === 0) return;
    steerAlong(s, course, out);
    const { yaw, pitch } = out;
    const error = Math.sqrt(yaw * yaw + pitch * pitch) / TUNING.gain;
    const miss = error * distance;
    if (aim.isRing && error > 0 && needsDodge(s, miss - aim.radius, aim.z - s.z)) {
      out.yaw = yaw / (error * TUNING.gain);
      out.pitch = pitch / (error * TUNING.gain);
      out.dodge = true;
      return;
    }
    correcting = miss > aim.radius * (correcting ? TUNING.stopMiss : TUNING.startMiss);
    if (!correcting) {
      out.yaw = 0;
      out.pitch = 0;
    }
  }

  return { reset, act };
}

const evasion2: Vec3 = { x: 0, y: 0, z: 0 };
const vec = (): Vec3 => ({ x: 0, y: 0, z: 0 });

function set(out: Vec3, x: number, y: number, z: number): void {
  out.x = x;
  out.y = y;
  out.z = z;
}

/** Unit vector from the ship to the aim. Returns the distance. */
function towards(s: CruiseState, aim: Aim, out: Vec3): number {
  const dx = aim.x - s.x;
  const dy = aim.y - s.y;
  const dz = aim.z - s.z;
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const inv = 1 / (distance || 1);
  set(out, dx * inv, dy * inv, dz * inv);
  return distance;
}

/** Stick input that turns the heading toward `course`, proportional to the error and not yet limited. */
function steerAlong(s: CruiseState, course: Vec3, out: CruiseInput): void {
  const inv = 1 / Math.sqrt(s.nx * s.nx + s.nz * s.nz);
  const rx = s.nz * inv;
  const rz = -s.nx * inv;
  const { x, y, z } = course;
  out.yaw = TUNING.gain * (x * rx + z * rz);
  out.pitch = TUNING.gain * (x * s.ny * rz + y * (s.nz * rx - s.nx * rz) - z * s.ny * rx);
}

/** Whether the ship is about to pass outside the ring, by no more than one dodge. */
function needsDodge(s: CruiseState, outside: number, ahead: number): boolean {
  const { dodgeDistance, dodgeSeconds } = s.balance.cruise;
  if (outside <= 0 || outside >= dodgeDistance || s.dodgeCooldown > 0 || s.dodgeTimer > 0) {
    return false;
  }
  return ahead <= s.nz * speedOf(s) * dodgeSeconds * TUNING.dodgeLead;
}

/** Whether the straight way from the ship to `goal` enters the landmark. */
function runsThrough(s: CruiseState, goal: Aim, { x, y, z, radius }: Landmark): boolean {
  const way = { ax: s.x, ay: s.y, az: s.z, bx: goal.x, by: goal.y, bz: goal.z, radius };
  return distanceToLane(way, x, y, z) < radius;
}

/** Whether the way from `a` to `b` is steeper than the pilot tries, leaving `reach` to spare. */
function isSteep(a: Vec3, b: Vec3, reach: number): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy) - reach > TUNING.prizeSlope * (b.z - a.z);
}

/** A prize lies beside a gap. A gap that ends too far from it is not for the pilot who wants the prize. */
function leadsTo({ gap }: Landmark, goal: Aim): boolean {
  if (!goal.isPrize) return true;
  return !isSteep({ x: gap.bx, y: gap.by, z: gap.bz }, goal, goal.radius);
}

/** The first exotic matter that lies ahead of the next ring and is not too far off to come back from. */
function findPrize(s: CruiseState, next: Aim): Aim | null {
  const reach = s.stats.pickupRadius * s.balance.cruise.pickupRadiusScale + SHIP_RADIUS_CU;
  let prize: Aim | null = null;
  s.leg.pickups.forEach(({ kind, x, y, z }, i) => {
    if (kind !== 'exotic' || s.pickupTaken[i] === 1 || z <= s.z || z >= next.z) return;
    if (prize && z >= prize.z) return;
    const at = { x, y, z };
    if (isSteep(s, at, reach) || isSteep(at, next, reach)) return;
    prize = { ...at, radius: reach * TUNING.prizeFit, isRing: false, isPrize: true };
  });
  return prize;
}

/** The next pending ring of the target destination, or the destination itself. */
function findGoal(s: CruiseState): Aim {
  const leg = s.leg as Leg;
  let firstRing = 0;
  for (const { nodeId, rings, x, y, captureRadius } of leg.destinations) {
    const count = rings.length / 3;
    if (nodeId === s.targetNode) {
      for (let k = 0; k < count; k++) {
        if (s.ringState[firstRing + k] !== RingState.Pending) continue;
        const radius = ringRadiusOf(leg, k, count);
        const i = 3 * k;
        return { x: rings[i]!, y: rings[i + 1]!, z: rings[i + 2]!, radius, isRing: true };
      }
      return { x, y, z: leg.length, radius: captureRadius, isRing: false };
    }
    firstRing += count;
  }
  throw new Error(`target node ${s.targetNode} is not a destination of this leg`);
}
