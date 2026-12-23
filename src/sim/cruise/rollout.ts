import type { CruiseState } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import { C_CU, SHIP_RADIUS_CU } from '@/contracts/units';
import { cosh, exp, tanh } from '@/core/dmath';
import { fullTurnRate, handling } from './handling';
import { type CruiseSimState, HazardFlag, sideways } from './state';
import type { Gap, Hazard, Leg } from './v7';

const TUNING = {
  /** How far ahead the pilot looks, and the time step of that look, seconds. */
  horizon: 2.6,
  step: 0.04,
  /** Dust is judged further ahead, seconds: a big cloud takes longer to cross than the horizon. */
  dustHorizon: 8,
  /** Heat at which the pilot counts a pip as lost. */
  maxHeat: 0.8,
  /** Clouds count as this much bigger, because the ship will not fly exactly straight, cu. */
  dustMargin: 20,
  /** Turn command per unit of heading error. */
  gain: 5,
  /** Space the pilot always leaves, and the space it likes to have, cu. */
  margin: 3,
  comfort: 25,
  /** Costs. A hit outweighs everything else, and a later hit is better than an early one. */
  hit: 1e4,
  crowding: 25,
  detour: 100,
  missedAim: 60,
  heat: 40,
  drag: 10,
};

/** Where the pilot wants to go, and how closely. */
export interface Aim {
  x: number;
  y: number;
  z: number;
  radius: number;
  isRing: boolean;
  isPrize?: boolean;
}

export interface Rollout {
  cost: number;
  /** Seconds until the first hit, or Infinity. */
  hitTime: number;
}

export const speedOf = (s: CruiseState): number => {
  const { speedFloor } = s.balance.cruise;
  return C_CU * (speedFloor + (1 - speedFloor) * tanh(s.w));
};

/** The hazards the ship could meet within the horizon. */
export function hazardsAhead(s: CruiseState, out: Hazard[]): Hazard[] {
  out.length = 0;
  const { dodgeDistance } = s.balance.cruise;
  const speed = speedOf(s);
  const reach = speed * TUNING.horizon + dodgeDistance;
  const { hazards } = s.leg as Leg;
  for (let i = 0; i < hazards.length; i++) {
    const hazard = hazards[i]!;
    if (hazard.kind === 'debris' && s.hazardFlag[i] !== HazardFlag.Fresh) continue;
    const { vx = 0, vy = 0, vz = 0 } = hazard;
    const dx = hazard.x + vx * s.t - s.x;
    const dy = hazard.y + vy * s.t - s.y;
    const dz = hazard.z + vz * s.t - s.z;
    const drift = Math.sqrt(vx * vx + vy * vy + vz * vz) * TUNING.horizon;
    const near = hazard.kind === 'dust' ? speed * TUNING.dustHorizon : reach + drift;
    const range = near + hazard.radius + SHIP_RADIUS_CU + TUNING.comfort;
    if (dz > -range && dx * dx + dy * dy + dz * dz < range * range) out.push(hazard);
  }
  return out;
}

const turn: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * Flies a simple copy of the ship along `course` (a unit vector) and says how that goes. With `dash` it dodges
 * in that direction first. The copy eases its turns like the real one.
 */
export function rollOut(
  s: CruiseSimState,
  hazards: readonly Hazard[],
  aim: Aim,
  course: Vec3,
  dash: Vec3 | null,
  out: Rollout,
): Rollout {
  const { horizon, step, gain, margin, comfort } = TUNING;
  const { dodgeDistance, dodgeSeconds, dodgeRamSeconds, heatCoolPerSecond } = s.balance.cruise;
  const speed = speedOf(s);
  const fullRate = fullTurnRate(s);
  const blend = 1 - exp(-step / handling(s.balance).steerResponse);
  const heatScale = heatScaleOf(s);
  sideways(s, s.yawRate, s.pitchRate, turn);
  let { x, y, z, nx, ny, nz, heat } = s;
  let { x: tx, y: ty, z: tz } = turn;
  let crowding = 0;
  let burn = 0;
  let drag = 0;
  let dashLeft = dash ? dodgeSeconds : s.dodgeTimer;
  const dashSpeed = dodgeDistance / dodgeSeconds;
  const ddx = dash ? dash.x : s.dodgeX;
  const ddy = dash ? dash.y : s.dodgeY;
  const ddz = Math.max(0, dash ? dash.z : s.dodgeZ);
  const ramUntil = dash ? dodgeRamSeconds : s.ramTimer;
  const startDistance = distance(aim, x, y, z);
  out.hitTime = Infinity;
  out.cost = 0;

  let time = 0;
  while (time < horizon) {
    // Turn toward the course, easing like `steer` does.
    let gx = 0;
    let gy = 0;
    let gz = 0;
    if (dashLeft <= 0) {
      const along = course.x * nx + course.y * ny + course.z * nz;
      gx = course.x - along * nx;
      gy = course.y - along * ny;
      gz = course.z - along * nz;
      const error = Math.sqrt(gx * gx + gy * gy + gz * gz);
      const effort = along < 0 ? 1 : Math.min(1, error * gain);
      const scale = error > 0 ? (effort * fullRate) / error : 0;
      gx *= scale;
      gy *= scale;
      gz *= scale;
    }
    tx += (gx - tx) * blend;
    ty += (gy - ty) * blend;
    tz += (gz - tz) * blend;
    nx += tx * step;
    ny += ty * step;
    nz += tz * step;
    const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    nx *= inv;
    ny *= inv;
    nz *= inv;

    const dashed = Math.min(step, Math.max(0, dashLeft)) * dashSpeed;
    dashLeft -= step;
    x += nx * speed * step + ddx * dashed;
    y += ny * speed * step + ddy * dashed;
    z += nz * speed * step + ddz * dashed;
    time += step;

    let heating = 0;
    for (let i = 0; i < hazards.length; i++) {
      const hazard = hazards[i]!;
      const t = s.t + time;
      const dx = hazard.x + (hazard.vx ?? 0) * t - x;
      const dy = hazard.y + (hazard.vy ?? 0) * t - y;
      const dz = hazard.z + (hazard.vz ?? 0) * t - z;
      const wide = hazard.radius + SHIP_RADIUS_CU + comfort;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > wide * wide) continue;
      const room = Math.sqrt(d2) - hazard.radius;
      if (hazard.kind === 'dust') {
        if (room < margin) heating += hazard.heatRate;
      } else if (hazard.kind === 'darkCloud') {
        if (room < 0) drag += step;
      } else {
        const free = room - SHIP_RADIUS_CU;
        const isSmashed = hazard.kind === 'debris' && time < ramUntil;
        if (free < margin && !isSmashed && out.hitTime === Infinity) out.hitTime = time;
        if (!isSmashed) crowding = Math.max(crowding, 1 - Math.max(0, free) / comfort);
      }
    }
    heat = heating > 0 ? heat + heating * heatScale * step : heat - heatCoolPerSecond * step;
    if (heat < 0) heat = 0;
    burn = Math.max(burn, heat);
    if (heat >= TUNING.maxHeat && out.hitTime === Infinity) out.hitTime = time;
    if (out.hitTime !== Infinity || z >= aim.z) break;
  }

  if (out.hitTime === Infinity) {
    const range = speed * (TUNING.dustHorizon - TUNING.horizon);
    const total = heat + heatScale * dustAlong(hazards, x, y, z, nx, ny, nz, speed, range);
    burn = Math.max(burn, total);
    if (total >= TUNING.maxHeat) out.hitTime = horizon;
  }
  if (out.hitTime !== Infinity) {
    out.cost += TUNING.hit * (1 + horizon - out.hitTime);
  }
  if (z >= aim.z) {
    const lateral = distance(aim, x, y, aim.z) / aim.radius;
    out.cost += TUNING.missedAim * (lateral > 0.8 ? 1 + lateral : lateral * 0.2);
  } else {
    // Zero when flying straight at the aim.
    const travelled = speed * time;
    out.cost +=
      (TUNING.detour * (distance(aim, x, y, z) - (startDistance - travelled))) / travelled;
  }
  out.cost += TUNING.crowding * crowding + TUNING.heat * burn * burn + TUNING.drag * drag;
  return out;
}

/** Whether the dust in a landmark's own gap would cost hull at the current speed. */
export function isLaneTooHot(s: CruiseState, gap: Gap): boolean {
  const { ax, ay, az } = gap;
  const dx = gap.bx - ax;
  const dy = gap.by - ay;
  const dz = gap.bz - az;
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const { hazards } = s.leg as Leg;
  const nx = dx / length;
  const ny = dy / length;
  const nz = dz / length;
  const heat = dustAlong(hazards, ax, ay, az, nx, ny, nz, speedOf(s), length);
  return heat * heatScaleOf(s) >= TUNING.maxHeat;
}

/** Dust heats a fast ship more, and a shielded one less. */
const heatScaleOf = (s: CruiseState): number => Math.sqrt(cosh(s.w)) * s.stats.dustMul;

/** Heat, before `heatScaleOf`, from the dust on the next `range` cu of a straight course. Ignores cooling. */
function dustAlong(
  hazards: readonly Hazard[],
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  speed: number,
  range: number,
): number {
  let heat = 0;
  for (const hazard of hazards) {
    if (hazard.kind !== 'dust') continue;
    const dx = hazard.x - x;
    const dy = hazard.y - y;
    const dz = hazard.z - z;
    const middle = dx * nx + dy * ny + dz * nz;
    const reach = hazard.radius + TUNING.dustMargin;
    const half2 = reach * reach - (dx * dx + dy * dy + dz * dz - middle * middle);
    if (half2 <= 0) continue;
    const half = Math.sqrt(half2);
    const from = Math.max(0, middle - half);
    const to = Math.min(range, middle + half);
    if (to > from) heat += (hazard.heatRate * (to - from)) / speed;
  }
  return heat;
}

function distance(aim: Aim, x: number, y: number, z: number): number {
  const dx = aim.x - x;
  const dy = aim.y - y;
  const dz = aim.z - z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
