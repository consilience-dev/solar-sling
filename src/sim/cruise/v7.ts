/**
 * Fields of contracts v7 that this code already reads. Each one is optional and typed as in the contract, so
 * nothing changes when v7 lands, and this file can then go.
 */
import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard, LegSpec } from '@/contracts/cruise';

/** Drift of a debris or rogue hazard, cu/s: position = start + v * t. */
interface Drift {
  vx?: number;
  vy?: number;
  vz?: number;
}
export type Hazard = CruiseHazard & Drift;

/** The clear lane through or past a landmark, from a to b. `radius` is half its width. */
export interface Gap {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
}
export interface Landmark {
  kind: 'nebula' | 'asteroids' | 'rogue' | 'wreck' | 'pulsar';
  x: number;
  y: number;
  z: number;
  radius: number;
  gap: Gap;
}

export type Leg = LegSpec & {
  hazards: Hazard[];
  /** Radius of the last approach ring of each destination; absent = ringRadius. */
  lastRingRadius?: number;
  landmarks?: Landmark[];
};

export interface Starving {
  starveMode: 'off' | 'hull' | 'death';
  starveRefill: number;
}

const FALLBACK: Starving = { starveMode: 'death', starveRefill: 0 };

/** What an empty pantry does. A balance from before v7 ends the run. */
export function starving({ hunger }: BalanceConfig): Starving {
  const rules = hunger as BalanceConfig['hunger'] & Partial<Starving>;
  return rules.starveMode === undefined ? FALLBACK : (rules as Starving);
}

/** Radius of ring `index` out of `count` of one destination. The last one may be tighter. */
export function ringRadiusOf(leg: Leg, index: number, count: number): number {
  return index === count - 1 ? (leg.lastRingRadius ?? leg.ringRadius) : leg.ringRadius;
}
