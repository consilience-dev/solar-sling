/** Test pilots that fly generated legs. Only tests and evidence scripts import this file. */
import type { CruisePolicy } from '@/contracts/bots';
import type { CruiseInput, CruiseState } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import { DT, SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, sin, TAU } from '@/core/dmath';
import { cruise } from '@/sim';
import type { CourseLeg } from './contract';
import { type DriftingHazard, positionAt, speedAt } from './drift';
import { distance } from './lines';

const TUNING = {
  /** The pilot makes up its mind this often, in ticks. */
  thinkTicks: 3,
  /** How far ahead it looks, s, and in what steps. */
  horizon: 3,
  step: 0.05,
  /** Ways it considers: rings of headings around the direct one, rad. */
  fan: [0.06, 0.13, 0.22, 0.34, 0.5],
  spokes: 10,
  /** Free space it wants around hazards, cu. */
  room: 14,
  /** Share of a dust cloud's radius that it avoids. */
  dustCore: 0.9,
  /** A contact closer than this, s, that turning cannot avoid calls for a dodge. */
  panic: 0.7,
  /** Full stick from this heading error on, rad. */
  fullStick: 0.12,
  /** Sharpest turn toward a prize and from there back to the first ring, rad. */
  maxTurn: 0.55,
  /** Runway to line up the first ring after a prize, cu. */
  runway: 700,
};

const unit = (v: Vec3): Vec3 => {
  const k = 1 / Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  return { x: v.x * k, y: v.y * k, z: v.z * k };
};
const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** The ship's right and up for a heading `n`. */
function axesOf(n: Vec3): [Vec3, Vec3] {
  const flat = 1 / Math.sqrt(n.x * n.x + n.z * n.z);
  const right = { x: n.z * flat, y: 0, z: -n.x * flat };
  const up = {
    x: n.y * right.z,
    y: n.z * right.x - n.x * right.z,
    z: -n.y * right.x,
  };
  return [right, up];
}

/** `n` turned by `angle` toward the direction `spoke` of the plane across it. */
function tilt(n: Vec3, angle: number, spoke: number): Vec3 {
  const [right, up] = axesOf(n);
  const s = sin(angle) * cos(spoke);
  const t = sin(angle) * sin(spoke);
  const c = cos(angle);
  return {
    x: n.x * c + right.x * s + up.x * t,
    y: n.y * c + right.y * s + up.y * t,
    z: n.z * c + right.z * s + up.z * t,
  };
}

interface Look {
  /** Seconds until the first contact, or the horizon. */
  contact: number;
}

/**
 * `blind` only looks at the rings, `careful` also at what is in the way, and `greedy` goes for prizes too.
 */
export type PilotStyle = 'blind' | 'careful' | 'greedy';

/** Steers for its goal, around everything that will be in the way, and dodges when turning is too late. */
export function createPilot(style: PilotStyle): CruisePolicy {
  let heading: Vec3 = { x: 0, y: 0, z: 1 };
  let wait = 0;
  let prize = -1;

  /** Flies on in thought: turns toward `to`, optionally dashing along `dash` first. */
  function look(s: CruiseState, to: Vec3, near: readonly DriftingHazard[], dash?: Vec3): Look {
    const { steerRate, steerMassK, dodgeDistance, dodgeSeconds } = s.balance.cruise;
    const rate = (steerRate * s.stats.steerRateMul) / (1 + steerMassK * s.w);
    const speed = speedAt(s.w, s.balance);
    let n: Vec3 = { x: s.nx, y: s.ny, z: s.nz };
    const p: Vec3 = { x: s.x, y: s.y, z: s.z };
    for (let t = TUNING.step; t <= TUNING.horizon; t += TUNING.step) {
      const left = Math.sqrt(Math.max(0, 2 - 2 * dot(n, to)));
      const k = left > 0 ? Math.min(1, (rate * TUNING.step) / left) : 1;
      n = unit({
        x: n.x + (to.x - n.x) * k,
        y: n.y + (to.y - n.y) * k,
        z: n.z + (to.z - n.z) * k,
      });
      const run = speed * TUNING.step;
      const slide = dash && t <= dodgeSeconds ? (dodgeDistance / dodgeSeconds) * TUNING.step : 0;
      p.x += n.x * run + (dash?.x ?? 0) * slide;
      p.y += n.y * run + (dash?.y ?? 0) * slide;
      p.z += n.z * run + (dash?.z ?? 0) * slide;
      for (const h of near) {
        const core = h.kind === 'dust' ? h.radius * TUNING.dustCore : h.radius + SHIP_RADIUS_CU;
        const room = h.kind === 'dust' ? 0 : TUNING.room;
        if (distance(positionAt(h, s.t + t), p) < core + room) return { contact: t };
      }
    }
    return { contact: TUNING.horizon };
  }

  function choosePrize(s: CruiseState, firstRing: Vec3): void {
    if (prize >= 0 && (s.pickupTaken[prize] === 1 || s.leg.pickups[prize]!.z <= s.z)) prize = -1;
    if (prize >= 0 || style !== 'greedy') return;
    let nearest = Infinity;
    const { padWispFuel } = s.balance.cruise;
    const ahead = { x: s.nx, y: s.ny, z: s.nz };
    for (const p of s.leg.pickups) {
      if (
        s.pickupTaken[p.id] === 1 ||
        p.amount === padWispFuel ||
        p.z > firstRing.z - TUNING.runway
      )
        continue;
      const way = minus(p, s);
      if (way.z <= 0 || way.z >= nearest) continue;
      const there = unit(way);
      const back = unit(minus(firstRing, p));
      const least = cos(TUNING.maxTurn);
      if (dot(there, ahead) < least || dot(there, back) < least) continue;
      nearest = way.z;
      prize = p.id;
    }
  }

  return {
    reset() {
      wait = 0;
      prize = -1;
    },
    act(s, out) {
      out.boost = false;
      out.dodge = false;
      const now = { x: s.nx, y: s.ny, z: s.nz };
      const [right, up] = axesOf(now);
      if (wait <= 0) {
        wait = TUNING.thinkTicks;
        const goal = goalOf(s);
        if (goal.isRing && goal.index === 0) choosePrize(s, goal.at);
        else prize = -1;
        const direct = unit(minus(prize >= 0 ? s.leg.pickups[prize]! : goal.at, s));
        const reach = speedAt(s.w, s.balance) * TUNING.horizon;
        const near = (s.leg.hazards as DriftingHazard[]).filter(
          (h) =>
            style !== 'blind' &&
            h.kind !== 'darkCloud' &&
            distance(positionAt(h, s.t), s) < reach + h.radius + TUNING.room * 4,
        );
        // The straight way if it is clear, else the way it was already going, else the nearest clear one.
        let best = look(s, direct, near).contact;
        const kept = best < TUNING.horizon ? look(s, heading, near).contact : -1;
        if (kept > best) best = kept;
        else heading = direct;
        for (const angle of TUNING.fan) {
          if (best >= TUNING.horizon) break;
          for (let i = 0; i < TUNING.spokes; i++) {
            const way = tilt(direct, angle, (TAU * i) / TUNING.spokes);
            const { contact } = look(s, way, near);
            if (contact <= best) continue;
            best = contact;
            heading = way;
          }
        }
        if (best < TUNING.panic && s.dodgeCooldown <= 0 && s.dodgeTimer <= 0) {
          let pick = -1;
          for (let i = 0; i < TUNING.spokes; i++) {
            const a = (TAU * i) / TUNING.spokes;
            const dash = {
              x: right.x * cos(a) + up.x * sin(a),
              y: right.y * cos(a) + up.y * sin(a),
              z: right.z * cos(a) + up.z * sin(a),
            };
            const { contact } = look(s, heading, near, dash);
            if (contact <= best) continue;
            best = contact;
            pick = a;
          }
          if (pick >= 0) {
            out.yaw = cos(pick);
            out.pitch = sin(pick);
            out.dodge = true;
            return;
          }
        }
      }
      wait -= 1;
      const yaw = dot(heading, right) / TUNING.fullStick;
      const pitch = dot(heading, up) / TUNING.fullStick;
      const push = 1 / Math.max(1, Math.sqrt(yaw * yaw + pitch * pitch));
      out.yaw = yaw * push;
      out.pitch = pitch * push;
    },
  };
}

/** The next ring of the target that is still ahead, or the system itself. */
function goalOf(s: CruiseState): { at: Vec3; isRing: boolean; index: number } {
  const { x, y, rings } = s.leg.destinations.find((d) => d.nodeId === s.targetNode)!;
  for (let k = 0; k < rings.length; k += 3) {
    const at = { x: rings[k]!, y: rings[k + 1]!, z: rings[k + 2]! };
    if (at.z > s.z) return { at, isRing: true, index: k / 3 };
  }
  return { at: { x, y, z: s.leg.length }, isRing: false, index: -1 };
}

/** Flies a leg to its end. Without a policy the pilot never touches the stick. */
export function fly(
  leg: CourseLeg,
  targetNode: number,
  bearing: number,
  w: number,
  balance: CruiseState['balance'],
  policy?: CruisePolicy,
): CruiseState {
  // The simulation does not move hazards yet, so this moves a copy of them for it. The copy itself does not
  // drift, so the flights stay right once the simulation learns to.
  const still = { vx: 0, vy: 0, vz: 0 };
  const moving: CourseLeg = { ...leg, hazards: leg.hazards.map((h) => ({ ...h, ...still })) };
  const res = { ...balance.run.start };
  const s = cruise.create(moving, { bearing, w, targetNode }, balance.ship, res, balance);
  const input: CruiseInput = { yaw: 0, pitch: 0, boost: false, dodge: false };
  // The pilot looks at the leg as it was written, with starting places and drifts.
  const view: CruiseState = Object.create(s, { leg: { value: leg } });
  policy?.reset(view);
  while (s.outcome === null) {
    policy?.act(view, input);
    for (const [i, h] of leg.hazards.entries()) {
      Object.assign(moving.hazards[i]!, positionAt(h, s.t + DT));
    }
    cruise.step(s, input);
  }
  return s;
}
