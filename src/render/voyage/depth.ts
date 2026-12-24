import type { Vector4 } from 'three';

/**
 * One picture holds a pebble under the ship and a planet on the far side of its star. Near the ship the ground has the
 * depth that everything has, so that ship and ground hide each other. Beyond, its depth goes by the logarithm, in the
 * narrow band that is left behind the ship and its fire and in front of the sky. The same sums are in
 * `glsl/voyage-depth.glsl`.
 */
const TUNING = {
  /** From here on the logarithm counts, in units of the scene, and up to here it has steps left. */
  from: 110,
  to: 2e9,
  /** The end of the band. The stars lie at 0.99999. */
  end: 0.99995,
};

/** The numbers for the shader, for a camera with these planes. */
export function depthNumbers(near: number, far: number, out: Vector4): Vector4 {
  const a = (far + near) / (far - near);
  const b = (2 * far * near) / (far - near);
  const { from, to, end } = TUNING;
  return out.set(from, a, b, (end - (a - b / from)) / Math.log(to / from));
}

/** The depth of ground at `w` units before the camera, -1 to 1. */
export function groundDepth(w: number, k: Vector4): number {
  if (w <= k.x) return k.y - k.z / Math.max(w, 0.01);
  return k.y - k.z / k.x + k.w * Math.log(w / k.x);
}
