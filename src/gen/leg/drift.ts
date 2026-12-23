import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import { C_CU } from '@/contracts/units';
import { tanh } from '@/core/dmath';

/** Drift of a hazard, cu/s: its position at time t of the leg is start + v * t. */
export interface Drift {
  vx?: number;
  vy?: number;
  vz?: number;
}
export type DriftingHazard = CruiseHazard & Drift;

const TUNING = {
  /** Slowest ship that the gaps are kept clear for, as a rapidity below par. */
  slowShare: 0.5,
  /** Paths through a leg are at most this much longer than straight ahead. */
  detour: 1.15,
};

export const speedAt = (w: number, balance: BalanceConfig): number => {
  const { speedFloor } = balance.cruise;
  return C_CU * (speedFloor + (1 - speedFloor) * tanh(w));
};

export function positionAt(h: DriftingHazard, t: number): Vec3 {
  const { vx = 0, vy = 0, vz = 0 } = h;
  return { x: h.x + vx * t, y: h.y + vy * t, z: h.z + vz * t };
}

export function isDrifting(h: DriftingHazard): boolean {
  const { vx = 0, vy = 0, vz = 0 } = h;
  return vx !== 0 || vy !== 0 || vz !== 0;
}

/** When a par ship reaches the plane at `z`, s. */
export const meetTime = (z: number, parW: number, balance: BalanceConfig): number =>
  z / speedAt(parW, balance);

/** First and last time at which ships of all likely speeds reach the plane at `z`, s. */
export function meetWindow(z: number, parW: number, balance: BalanceConfig): [number, number] {
  const slow = speedAt(parW * TUNING.slowShare, balance);
  return [z / C_CU, (z * TUNING.detour) / slow];
}
