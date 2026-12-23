import type { CruiseHazard, LegLandmark, LegSpec } from '@/contracts/cruise';
import { SHIP_RADIUS_CU } from '@/contracts/units';

/** Any hazard, with the drift that only debris and rogue bodies may have. Absent means it stands still. */
export type Hazard = CruiseHazard & { vx?: number; vy?: number; vz?: number };

export type Landmark = LegLandmark;
/** The marked lane through or past a landmark, from a to b. `radius` is half its width. */
export type Gap = LegLandmark['gap'];

/** A leg whose hazards can all be asked for their drift. */
export type Leg = LegSpec & { hazards: Hazard[] };

/**
 * What every tick asks of every hazard, packed for speed. `create` builds it once and copies of a state share
 * it, so a leg must not be edited, nor `s.leg` swapped for one with other hazards, after `create`.
 */
export interface HazardTable {
  /** Per hazard: start z, drift along z, and contact distance from its centre. */
  bounds: Float64Array;
  /** Indices of the hazards that pay for passing close: rogue bodies, and rocks for a near miss. */
  payers: readonly number[];
}

export function hazardTable(leg: LegSpec): HazardTable {
  const bounds = new Float64Array(leg.hazards.length * 3);
  const payers: number[] = [];
  (leg.hazards as Hazard[]).forEach(({ kind, z, vz = 0, radius }, i) => {
    bounds.set([z, vz, radius + SHIP_RADIUS_CU], 3 * i);
    if (kind === 'rogue' || kind === 'debris') payers.push(i);
  });
  return { bounds, payers };
}

/** Radius of ring `index` out of `count` of one destination. The last one may be tighter. */
export function ringRadiusOf(leg: LegSpec, index: number, count: number): number {
  return index === count - 1 ? (leg.lastRingRadius ?? leg.ringRadius) : leg.ringRadius;
}
