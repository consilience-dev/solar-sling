import { type PerspectiveCamera, Vector3 } from 'three';
import { aberrate, doppler } from '@/core/lorentz';

/** Where something is in the picture. */
export interface Mark {
  /** Shares of the picture's width and height, from its top left corner. */
  x: number;
  y: number;
  /** In front of the camera. Without that `x` and `y` point the way to turn to it. */
  isAhead: boolean;
  /** Its radius as a share of the picture's height, about. */
  radius: number;
  /** Straight to it, cu. */
  away: number;
}

const rest = new Vector3();
const seen = new Vector3();

/** Where a thing at rest is seen from the camera, for a ship that moves with `beta`, world axes, light speed 1. */
export function markOf(
  at: Vector3,
  radius: number,
  beta: Vector3,
  camera: PerspectiveCamera,
): Mark {
  rest.copy(at).sub(camera.position);
  const away = rest.length();
  rest.divideScalar(away || 1);
  aberrate(rest, beta, seen);
  // What lies ahead is seen smaller by as much as its light is shifted.
  const wide = radius / Math.max(away, radius, 1) / doppler(rest, beta);
  seen.transformDirection(camera.matrixWorldInverse);
  const depth = -seen.z;
  const tangent = Math.tan((camera.fov * Math.PI) / 360);
  const reach = Math.max(Math.abs(depth), 1e-3) * tangent;
  return {
    x: 0.5 + (0.5 * seen.x) / (reach * camera.aspect),
    y: 0.5 - (0.5 * seen.y) / reach,
    isAhead: depth > 0,
    radius: (0.5 * wide) / reach,
    away,
  };
}
