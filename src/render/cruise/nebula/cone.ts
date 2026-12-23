import type { PerspectiveCamera, Vector3, Vector4 } from 'three';
import { Vector3 as Vec } from 'three';

const TUNING = {
  /** Points around the outline used to find its box on screen. */
  outline: 24,
  /** Outlines wider than this half angle (rad), or this close to the camera plane, take the whole screen. */
  maxHalf: 1.2,
  minForward: 0.06,
  /** Inside this many radii of the centre the volume surrounds the camera. */
  inside: 1.01,
};

export interface ApparentCone {
  /** Unit direction to the centre of the outline, as seen by the moving observer. */
  dir: Vector3;
  /** Half angle, rad. Math.PI when the observer is inside. */
  half: number;
}

/** Aberrated angle from the direction of travel. Continuous through pi, for outlines that surround the pole. */
function aberrateAngle(theta: number, beta: number): number {
  const k = Math.sqrt((1 - beta) / (1 + beta));
  const turn = theta > Math.PI ? 2 * Math.PI : 0;
  return turn + 2 * Math.atan(k * Math.tan(theta / 2));
}

const across = new Vec();

/**
 * Outline of a sphere at rest, seen at speed. Aberration maps circles on the sky to circles,
 * so the outline is again a cone and its two ends in the plane of motion give it exactly.
 */
export function apparentCone(
  offset: Vector3,
  radius: number,
  betaDir: Vector3,
  beta: number,
  out: ApparentCone,
): ApparentCone {
  const dist = offset.length();
  if (dist <= radius * TUNING.inside) {
    out.dir.copy(betaDir);
    out.half = Math.PI;
    return out;
  }
  const a = Math.asin(radius / dist);
  const cos = Math.min(1, Math.max(-1, offset.dot(betaDir) / dist));
  const theta = Math.acos(cos);
  across.copy(offset).addScaledVector(betaDir, -cos * dist);
  if (across.lengthSq() < 1e-12 * dist * dist) {
    // Straight ahead or behind: any perpendicular will do.
    across.set(1, 0, 0);
    if (Math.abs(betaDir.x) > 0.9) across.set(0, 1, 0);
    across.addScaledVector(betaDir, -across.dot(betaDir));
  }
  across.normalize();
  const low = aberrateAngle(theta - a, beta);
  const high = aberrateAngle(theta + a, beta);
  const mid = 0.5 * (low + high);
  out.half = 0.5 * (high - low);
  out.dir.copy(betaDir).multiplyScalar(Math.cos(mid)).addScaledVector(across, Math.sin(mid));
  return out;
}

const e1 = new Vec();
const e2 = new Vec();
const p = new Vec();
const forward = new Vec();

/** Box of the cone in normalised device coordinates (x0, y0, x1, y1). False when it is off screen. */
export function coneBounds(cone: ApparentCone, camera: PerspectiveCamera, out: Vector4): boolean {
  out.set(-1, -1, 1, 1);
  if (cone.half > TUNING.maxHalf) return true;
  const m = camera.projectionMatrix.elements;
  forward.set(0, 0, -1).transformDirection(camera.matrixWorld);
  const corner = Math.atan(Math.hypot(1 / m[0]!, 1 / m[5]!));
  const away = Math.acos(Math.min(1, Math.max(-1, forward.dot(cone.dir))));
  if (away - cone.half > corner) return false;
  e1.set(0, 1, 0);
  if (Math.abs(cone.dir.y) > 0.9) e1.set(1, 0, 0);
  e1.cross(cone.dir).normalize();
  e2.crossVectors(cone.dir, e1);
  const reach = Math.tan(cone.half) / Math.cos(Math.PI / TUNING.outline);
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < TUNING.outline; i++) {
    const a = (2 * Math.PI * i) / TUNING.outline;
    p.copy(cone.dir)
      .addScaledVector(e1, reach * Math.cos(a))
      .addScaledVector(e2, reach * Math.sin(a))
      .transformDirection(camera.matrixWorldInverse);
    if (-p.z < TUNING.minForward) return true;
    const x = (m[0]! * p.x) / -p.z;
    const y = (m[5]! * p.y) / -p.z;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x0 >= 1 || y0 >= 1 || x1 <= -1 || y1 <= -1) return false;
  out.set(Math.max(-1, x0), Math.max(-1, y0), Math.min(1, x1), Math.min(1, y1));
  return true;
}
