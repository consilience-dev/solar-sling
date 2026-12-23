import type { CruiseHazard, LegSpec } from '@/contracts/cruise';
import type { Drift } from './drift';

/**
 * Fields of contracts v7 that the generator already writes. They match the planner's text, so once v7 is
 * on main this file and `Drift` go away and every `CourseLeg` becomes a plain `LegSpec`.
 */
export interface LegLandmark {
  kind: 'nebula' | 'asteroids' | 'rogue' | 'wreck' | 'pulsar';
  x: number;
  y: number;
  z: number;
  radius: number;
  /** The clear lane through or past the place, from a to b. */
  gap: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; radius: number };
}

export interface CourseLeg extends LegSpec {
  hazards: Array<CruiseHazard & Drift>;
  landmarks?: LegLandmark[];
  /** Radius of the last ring of every destination. Absent means `ringRadius`. */
  lastRingRadius?: number;
}
