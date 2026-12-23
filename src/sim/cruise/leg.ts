import type { CruiseHazard, LegLandmark, LegSpec } from '@/contracts/cruise';

/** Any hazard, with the drift that only debris and rogue bodies may have. Absent means it stands still. */
export type Hazard = CruiseHazard & { vx?: number; vy?: number; vz?: number };

export type Landmark = LegLandmark;
/** The marked lane through or past a landmark, from a to b. `radius` is half its width. */
export type Gap = LegLandmark['gap'];

/** A leg whose hazards can all be asked for their drift. */
export type Leg = LegSpec & { hazards: Hazard[] };

/** Radius of ring `index` out of `count` of one destination. The last one may be tighter. */
export function ringRadiusOf(leg: LegSpec, index: number, count: number): number {
  return index === count - 1 ? (leg.lastRingRadius ?? leg.ringRadius) : leg.ringRadius;
}
