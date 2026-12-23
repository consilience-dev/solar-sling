import { Matrix4, Quaternion, Vector3 } from 'three';
import type { momentum } from '@/sim';

type FlightState = momentum.FlightState;

type Vec3 = momentum.Dir;

/** State between two ticks in world axes: sim (x, y, z) is world (x, y, -z). */
export interface FlightPose {
  position: Vector3;
  velocity: Vector3;
  /** Unit velocity. */
  course: Vector3;
  nose: Vector3;
  up: Vector3;
  /** Turns the model's -z to the nose and its +y to `up`. */
  attitude: Quaternion;
  w: number;
  t: number;
  /** Course seconds per real second. Rocks drift by the course clock. */
  pace: number;
  /** The gravity drive has no front: it pushes any way, and the hull only leans. */
  gravity: boolean;
  /** Which way the engines push, or would push. */
  push: Vector3;
  /** A push is held. With the rocket the nose always points the way. */
  aiming: boolean;
  fuel: number;
}

export const createFlightPose = (): FlightPose => ({
  position: new Vector3(),
  velocity: new Vector3(0, 0, -1),
  course: new Vector3(0, 0, -1),
  nose: new Vector3(0, 0, -1),
  up: new Vector3(0, 1, 0),
  attitude: new Quaternion(),
  w: 0,
  t: 0,
  pace: 1,
  gravity: false,
  push: new Vector3(0, 0, -1),
  aiming: true,
  fuel: 0,
});

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const origin = new Vector3();
const basis = new Matrix4();

function mix(a: Vec3, b: Vec3, t: number, out: Vector3): Vector3 {
  return out.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), -lerp(a[2], b[2], t)).normalize();
}

/** Attitude of something that looks along `nose` with its top toward `up`. */
export function attitudeOf(nose: Vector3, up: Vector3, out: Quaternion): Quaternion {
  return out.setFromRotationMatrix(basis.lookAt(origin, nose, up));
}

export function interpolateFlight(
  prev: FlightState,
  curr: FlightState,
  alpha: number,
  out: FlightPose,
): FlightPose {
  out.position.set(
    lerp(prev.x, curr.x, alpha),
    lerp(prev.y, curr.y, alpha),
    -lerp(prev.z, curr.z, alpha),
  );
  out.velocity.set(
    lerp(prev.vx, curr.vx, alpha),
    lerp(prev.vy, curr.vy, alpha),
    -lerp(prev.vz, curr.vz, alpha),
  );
  if (out.velocity.lengthSq() > 1e-6) out.course.copy(out.velocity).normalize();
  mix(prev.nose, curr.nose, alpha, out.nose);
  mix(prev.up, curr.up, alpha, out.up);
  attitudeOf(out.nose, out.up, out.attitude);
  out.w = lerp(prev.w, curr.w, alpha);
  out.t = lerp(prev.t, curr.t, alpha);
  const seconds = curr.seconds - prev.seconds;
  if (seconds > 0) out.pace = (curr.t - prev.t) / seconds;
  out.gravity = curr.engine === 'drive';
  const { push } = curr;
  out.aiming = !out.gravity || push.some((k) => k !== 0);
  if (!out.gravity) out.push.copy(out.nose);
  else if (out.aiming) mix(push, push, 0, out.push);
  out.fuel = lerp(prev.fuel, curr.fuel, alpha);
  return out;
}
