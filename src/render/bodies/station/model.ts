import type { P3, Parts } from './parts';

/** Additive light drawn over the station. */
export interface Glow {
  kind: 'halo' | 'beam';
  at: P3;
  /** Beam direction. */
  toward?: P3;
  size: number;
  /** Beam length. */
  length?: number;
  color: string;
  strength: number;
  rig: number;
}

/** Station-local axes: +Y is the spin axis, +Z leans toward the Transit camera, radius 1 is the collision circle. */
export interface StationModel {
  parts: Parts;
  glows: Glow[];
  /** Angle between the camera's line of sight and the deck, radians: Transit, then Cruise. */
  lift: readonly [number, number];
  /** Moves the model so that it fills its collision circle, in Transit screen units. */
  shift: number;
  /** Where a docking ship sets down, station-local. Not every station has a place for it. */
  mat?: P3;
  signAt: P3;
  rotorAt: readonly [number, number];
  /** Turns per second. */
  ringRate: number;
  rotorRate: number;
  /** Slow yaw back and forth of the whole body, radians. */
  sway: number;
  /** Local position, colour and reach of the light the station throws on itself. */
  lamp: { at: P3; onSign: boolean; color: string; reach: number };
}
