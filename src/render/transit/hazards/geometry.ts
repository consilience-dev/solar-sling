import type { FieldSpec, FlareEvent, HazardSpec } from '@/contracts';
import { TAU, wrapPi } from '@/core/dmath';

/**
 * Where hazards are at time t, with the formulas of 03-transit-spec sections 5 and 9.
 * The shaders only draw what these functions return, and the tests fly the real sim into the results.
 */
type Hazard<K extends HazardSpec['kind']> = Extract<HazardSpec, { kind: K }>;
type Field<K extends FieldSpec['kind']> = Extract<FieldSpec, { kind: K }>;

/** Direction of beam `i`, -PI..PI from +x. */
export function beamAngle(h: Hazard<'beam'>, i: number, t: number): number {
  return wrapPi(h.phase0 + h.angVel * t + (i * TAU) / h.count);
}

export type FlareStage = 'idle' | 'warn' | 'front' | 'spent';
export interface FlareNow {
  stage: FlareStage;
  /** Share of the warning that has passed, 0..1. */
  warned: number;
  /** Distance of the front from the body centre. It keeps growing after the front is spent. */
  front: number;
}

/** `surface` is the body's current radius. */
export function flareAt(e: FlareEvent, surface: number, t: number, out: FlareNow): FlareNow {
  out.front = surface + e.speed * Math.max(0, t - e.t0);
  out.warned = Math.min(1, Math.max(0, 1 - (e.t0 - t) / Math.max(e.warn, 1e-6)));
  if (t < e.t0 - e.warn) out.stage = 'idle';
  else if (t < e.t0) out.stage = 'warn';
  else out.stage = out.front <= e.range ? 'front' : 'spent';
  return out;
}

export function rockAngle(h: Hazard<'belt'>, rock: number, t: number): number {
  const { r, angle0 } = h.rocks[rock]!;
  return angle0 + rockAngVel(h, r) * t;
}
export function rockAngVel(h: Hazard<'belt'>, r: number): number {
  const ratio = h.rRef / r;
  return h.dir * h.angVelRef * ratio * Math.sqrt(ratio);
}

/** Radius of the shell's front. It does damage only while this lies between 0 and maxRadius. */
export function shellFront(h: Hazard<'shell'>, t: number): number {
  return h.speed * (t - h.t0);
}

/** Phase of a gravitational wave. The push is outward where its cosine is positive. */
export function gwavePhase(f: Field<'gwave'>, psi: number, d: number, t: number): number {
  return 2 * (psi - f.omega * t) + (TAU * d) / f.wavelength;
}
