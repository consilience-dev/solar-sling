import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import { C_CU, SHIP_RADIUS_CU } from '@/contracts/units';
import { cosh, exp, log, tanh } from '@/core/dmath';
import { distance, dot } from './lines';

const TUNING = {
  /** Slowest ship that the gaps are kept clear for, as a share of the par rapidity. */
  slowShare: 0.5,
  /** Paths through a leg are at most this much longer than straight ahead. */
  detour: 1.25,
};

export const speedAt = (w: number, balance: BalanceConfig): number => {
  const { speedFloor } = balance.cruise;
  return C_CU * (speedFloor + (1 - speedFloor) * tanh(w));
};

/** How far a ship gets per second on the player's clock, cu. The app runs the flight faster as the ship does. */
export const pacedSpeedAt = (w: number, balance: BalanceConfig): number => {
  const { paceCruise, paceCruiseGammaExp, paceMax } = balance.run;
  const pace = paceCruise * exp(paceCruiseGammaExp * log(cosh(w)));
  return speedAt(w, balance) * Math.min(paceMax, pace);
};

const driftOf = (h: CruiseHazard): Vec3 => {
  if (h.kind !== 'debris' && h.kind !== 'rogue') return { x: 0, y: 0, z: 0 };
  return { x: h.vx ?? 0, y: h.vy ?? 0, z: h.vz ?? 0 };
};

export function positionAt(h: CruiseHazard, t: number): Vec3 {
  const v = driftOf(h);
  return { x: h.x + v.x * t, y: h.y + v.y * t, z: h.z + v.z * t };
}

export function isDrifting(h: CruiseHazard): boolean {
  const v = driftOf(h);
  return v.x !== 0 || v.y !== 0 || v.z !== 0;
}

/** When a par ship reaches the plane at `z`, s. */
export const meetTime = (z: number, parW: number, balance: BalanceConfig): number =>
  z / speedAt(parW, balance);

/** When a par ship that flies to the start of a gap and then along it gets to `p` in it, s. */
export const laneTime = (gap: { a: Vec3 }, p: Vec3, parW: number, balance: BalanceConfig): number =>
  (distance({ x: 0, y: 0, z: 0 }, gap.a) + distance(gap.a, p)) / speedAt(parW, balance);

/** When a par ship meets a hazard, s. `slope` is the length of its path per cu ahead. */
export const meetTimeOf = (h: CruiseHazard, parW: number, balance: BalanceConfig, slope = 1) =>
  h.z / (speedAt(parW, balance) / slope - driftOf(h).z);

/** First and last time at which ships of all likely speeds meet a hazard, s. */
export function meetWindow(
  h: CruiseHazard,
  parW: number,
  balance: BalanceConfig,
): [number, number] {
  const slow = speedAt(parW * TUNING.slowShare, balance);
  const vz = driftOf(h).z;
  return [(h.z - h.radius) / (C_CU - vz), (h.z + h.radius) / (slow / TUNING.detour - vz)];
}

/**
 * When a par ship that starts out along the unit vector `way` and never steers hits a rock or body, s. Null when
 * it does not.
 */
export function hitTime(
  h: CruiseHazard,
  way: Vec3,
  parW: number,
  balance: BalanceConfig,
): number | null {
  if (h.kind !== 'debris' && h.kind !== 'rogue') return null;
  const speed = speedAt(parW, balance);
  const v = driftOf(h);
  // The ship as the hazard sees it: starting at -h, moving at the difference of the speeds.
  const u = { x: way.x * speed - v.x, y: way.y * speed - v.y, z: way.z * speed - v.z };
  const along = dot(h, u) / dot(u, u);
  const reach = h.radius + SHIP_RADIUS_CU;
  const inside = reach * reach - (dot(h, h) - along * along * dot(u, u));
  return inside <= 0 || along <= 0 ? null : along - Math.sqrt(inside / dot(u, u));
}
