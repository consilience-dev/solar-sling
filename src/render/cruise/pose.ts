import { Vector3 } from 'three';
import { C_CU, type CruiseHazard, type CruiseState } from '@/contracts';

/** Ship state interpolated between two sim ticks, in world axes: sim (x, y, z) is world (x, y, -z). */
export interface CruisePose {
  position: Vector3;
  /** Unit heading. The velocity is along it. */
  heading: Vector3;
  w: number;
  beta: number;
  gamma: number;
  heat: number;
  /** Sim z divided by the leg length, 0..1. */
  progress: number;
  /** Sim seconds since the leg began. */
  t: number;
}

export const createPose = (): CruisePose => ({
  position: new Vector3(),
  heading: new Vector3(0, 0, -1),
  w: 0,
  beta: 0,
  gamma: 1,
  heat: 0,
  progress: 0,
  t: 0,
});

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function interpolatePose(
  prev: CruiseState,
  curr: CruiseState,
  alpha: number,
  out: CruisePose,
): CruisePose {
  const z = lerp(prev.z, curr.z, alpha);
  out.position.set(lerp(prev.x, curr.x, alpha), lerp(prev.y, curr.y, alpha), -z);
  out.heading
    .set(
      lerp(prev.nx, curr.nx, alpha),
      lerp(prev.ny, curr.ny, alpha),
      -lerp(prev.nz, curr.nz, alpha),
    )
    .normalize();
  out.w = lerp(prev.w, curr.w, alpha);
  out.beta = Math.tanh(out.w);
  out.gamma = Math.cosh(out.w);
  out.heat = lerp(prev.heat, curr.heat, alpha);
  out.progress = Math.min(1, Math.max(0, z / curr.leg.length));
  out.t = lerp(prev.t, curr.t, alpha);
  return out;
}

/** Forward speed in cu per sim second. */
export function simSpeedOf(s: CruiseState, beta: number): number {
  const { speedFloor } = s.balance.cruise;
  return C_CU * (speedFloor + (1 - speedFloor) * beta);
}

/** Where a hazard is after `t` seconds, in sim axes. Debris and rogue bodies may drift. */
export function hazardAt(h: CruiseHazard, t: number, out: Vector3): Vector3 {
  if (h.kind !== 'debris' && h.kind !== 'rogue') return out.set(h.x, h.y, h.z);
  const { vx = 0, vy = 0, vz = 0 } = h;
  return out.set(h.x + vx * t, h.y + vy * t, h.z + vz * t);
}
