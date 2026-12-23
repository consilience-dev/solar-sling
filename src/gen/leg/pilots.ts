/** Test pilots that fly generated legs. Only tests and evidence scripts import this file. */
import type { CruisePolicy } from '@/contracts/bots';
import type { CruiseInput, CruisePickup, CruiseState, LegSpec } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import { C_CU, SHIP_RADIUS_CU } from '@/contracts/units';
import { tanh } from '@/core/dmath';
import { cruise } from '@/sim';
import { isSolid } from './course';
import { distance } from './lines';

const TUNING = {
  /** Aim error that needs no correction, as a fraction of the ship's reach at the pad. */
  slack: 0.5,
  /** Share of the full turn rate a detour may count on. */
  turnShare: 0.6,
  /** Sharpest turn from a pad back to the first ring, rad. */
  maxReturn: 0.45,
  /** Free space wanted around rocks on the way to a pad, cu. */
  rockRoom: 8,
  /** A dash is worth it when the miss is at least this share of its length. */
  dodgeShare: 0.6,
  /** The line pilot aims this far ahead, and steers fully from this miss on, cu. */
  lookAhead: 300,
  fullSteerMiss: 20,
  /** Distance to a rock at which the pilot dodges it, cu. */
  brakeRoom: 90,
  /** Runway to line up the first ring, cu. */
  runway: 500,
};

const speedOf = (s: CruiseState): number => {
  const { speedFloor } = s.balance.cruise;
  return C_CU * (speedFloor + (1 - speedFloor) * tanh(s.w));
};

const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

/** Goes for whichever fuel pad pays best per second right now, then flies the rings of its target. Dodges rocks. */
export function createPadRouter(): CruisePolicy {
  const rings = cruise.createAutopilot();
  let goal: CruisePickup | null = null;
  return {
    reset(s) {
      goal = null;
      rings.reset(s);
    },
    act(s, out) {
      const target = s.leg.destinations.find((d) => d.nodeId === s.targetNode)!;
      const firstRing = { x: target.rings[0]!, y: target.rings[1]!, z: target.rings[2]! };
      if (goal && (s.pickupTaken[goal.id] === 1 || goal.z <= s.z)) goal = null;
      if (!goal) {
        let best = 0;
        for (const pad of s.leg.pickups) {
          const value = worth(s, pad, firstRing);
          if (value <= best) continue;
          best = value;
          goal = pad;
        }
      }
      if (avoidRock(s, out)) return;
      if (goal) steerTo(s, goal, reachOf(s), out);
      else if (s.z < firstRing.z) steerTo(s, firstRing, s.leg.ringRadius, out);
      else rings.act(s, out);
    },
  };
}

/**
 * Fuel gained per second of flight, after paying for the turn to the pad and back to the first ring.
 * Dodges cover what they can for free. 0 when the pad is out of reach or behind a rock.
 */
function worth(s: CruiseState, pad: CruisePickup, firstRing: Vec3): number {
  if (pad.kind !== 'fuel' || s.pickupTaken[pad.id] === 1) return 0;
  const way = minus(pad, s);
  const back = minus(firstRing, pad);
  if (way.z <= 0 || back.z < TUNING.runway) return 0;
  const { steerRate, steerMassK, steerFuelPerSecond } = s.balance.cruise;
  const rate = steerRate / (1 + steerMassK * s.w);
  const run = distance(pad, s);
  const seconds = run / speedOf(s);
  const turn = Math.max(0, missOf(s, pad).total - freeReach(s, run)) / run;
  if (turn > rate * seconds * TUNING.turnShare) return 0;
  // How far a ship that flies on straight through the pad ends up from the first ring.
  const dx = back.x - (way.x / way.z) * back.z;
  const dy = back.y - (way.y / way.z) * back.z;
  const turnBack = Math.max(0, Math.sqrt(dx * dx + dy * dy) - freeReach(s, back.z)) / back.z;
  if (turnBack > TUNING.maxReturn) return 0;
  const isBlocked = s.leg.hazards.some((h) => {
    if (!isSolid(h) || h.z < s.z || h.z > pad.z) return false;
    const t = (h.z - s.z) / way.z;
    const at = { x: s.x + way.x * t, y: s.y + way.y * t, z: h.z };
    return distance(at, h) < h.radius + SHIP_RADIUS_CU + TUNING.rockRoom;
  });
  if (isBlocked) return 0;
  return (pad.amount - ((turn + turnBack) / rate) * steerFuelPerSecond) / seconds;
}

/** Miss at the pad, cu, along the ship's right and up, if it keeps its heading. */
function missOf(s: CruiseState, p: Vec3): { right: number; up: number; total: number } {
  const way = minus(p, s);
  const flat = Math.sqrt(s.nx * s.nx + s.nz * s.nz);
  const right = (way.x * s.nz - way.z * s.nx) / flat;
  const up = way.y * flat - ((way.x * s.nx + way.z * s.nz) / flat) * s.ny;
  return { right, up, total: Math.sqrt(right * right + up * up) };
}

const reachOf = (s: CruiseState): number =>
  s.stats.pickupRadius * s.balance.cruise.pickupRadiusScale;

/** Sideways distance that dodges can cover for free over the next `run` cu. */
function freeReach(s: CruiseState, run: number): number {
  const { dodgeDistance, dodgeSeconds, dodgeCooldown } = s.balance.cruise;
  const seconds = run / speedOf(s) - s.dodgeCooldown - dodgeSeconds;
  return seconds < 0 ? 0 : (1 + Math.floor(seconds / dodgeCooldown)) * dodgeDistance;
}

/** Dodges away from a rock dead ahead. Returns whether it did. */
function avoidRock(s: CruiseState, out: CruiseInput): boolean {
  if (s.dodgeCooldown > 0 || s.dodgeTimer > 0) return false;
  for (const h of s.leg.hazards) {
    if (!isSolid(h) || h.z < s.z || h.z - s.z > h.radius + TUNING.brakeRoom) continue;
    const miss = missOf(s, h);
    if (miss.total > h.radius + SHIP_RADIUS_CU + TUNING.rockRoom) continue;
    const inverse = miss.total > 0 ? -1 / miss.total : 0;
    out.yaw = miss.total > 0 ? miss.right * inverse : 1;
    out.pitch = miss.up * inverse;
    out.boost = false;
    out.dodge = true;
    return true;
  }
  return false;
}

/** Dodges toward `p` as long as that helps, and steers only for what dodging cannot reach. */
function steerTo(s: CruiseState, p: Vec3, reach: number, out: CruiseInput): void {
  const miss = missOf(s, p);
  const inverse = miss.total > 0 ? 1 / miss.total : 0;
  out.yaw = 0;
  out.pitch = 0;
  out.boost = false;
  out.dodge = false;
  if (s.dodgeTimer > 0) return;
  // A full dash must not overshoot by more than it corrects.
  const helps = miss.total > s.balance.cruise.dodgeDistance * TUNING.dodgeShare;
  const mustSteer = miss.total > reach * TUNING.slack + freeReach(s, distance(p, s));
  if (helps && s.dodgeCooldown <= 0) out.dodge = true;
  if (!helps && miss.total <= reach * TUNING.slack) return;
  if (helps && !out.dodge && !mustSteer) return;
  out.yaw = miss.right * inverse;
  out.pitch = miss.up * inverse;
}

/** Keeps to the true line of its target. It neither dodges nor looks for pads. */
export function createLinePilot(): CruisePolicy {
  return {
    reset() {},
    act(s, out) {
      const { x, y } = s.leg.destinations.find((d) => d.nodeId === s.targetNode)!;
      const f = Math.min(1, (s.z + TUNING.lookAhead) / s.leg.length);
      const miss = missOf(s, { x: x * f, y: y * f, z: f * s.leg.length });
      const push = Math.min(1, miss.total / TUNING.fullSteerMiss) / (miss.total || 1);
      out.yaw = miss.right * push;
      out.pitch = miss.up * push;
      out.boost = false;
      out.dodge = false;
    },
  };
}

export interface Flight {
  end: CruiseState;
  /** Fuel from pads, without what the rings gave. */
  padFuel: number;
  /** Fuel spent on steering. */
  burned: number;
}

/** Flies a leg to its end. Without a policy the pilot never touches the stick. */
export function fly(
  leg: LegSpec,
  targetNode: number,
  bearing: number,
  w: number,
  balance: CruiseState['balance'],
  policy?: CruisePolicy,
): Flight {
  const res = { ...balance.run.start };
  const s = cruise.create(leg, { bearing, w, targetNode }, balance.ship, res, balance);
  const input: CruiseInput = { yaw: 0, pitch: 0, boost: false, dodge: false };
  policy?.reset(s);
  let padFuel = 0;
  const before = s.res.fuel;
  let ringFuel = 0;
  while (s.outcome === null) {
    policy?.act(s, input);
    cruise.step(s, input);
    for (const event of s.events) {
      if (event.type === 'pickup' && event.kind === 'fuel') padFuel += event.amount;
      if (event.type === 'ringPass') {
        ringFuel += event.clean ? balance.cruise.cleanRingFuel : balance.cruise.ringFuel;
      }
    }
  }
  return { end: s, padFuel, burned: before + padFuel + ringFuel - s.res.fuel };
}
