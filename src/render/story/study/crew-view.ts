import { Color, Vector3 } from 'three';
import { BEACONS } from './corridor';
import type { Lamp } from './develop';

/** Where the camera stands and what lights the passage. The people of tools/people are drawn by the same lamps. */
export const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const spot = (
  at: Vector3,
  to: Vector3,
  color: Color,
  size: number,
  angle: number,
): Lamp => ({
  ...{ kind: 'spot', at, to, color, size, angle },
});
export interface View {
  eye: Vector3;
  at: Vector3;
  up: Vector3;
  fov: number;
}
const up = v(0.045, 1, 0);
export const VIEWS: Record<string, View> = {
  'story-crew': { eye: v(-0.42, 1.42, 1.95), at: v(-0.1, 1.4, 0), up, fov: 37 },
  // Close enough to read his face.
  'story-crew-face': { eye: v(-0.06, 1.6, 1.5), at: v(0.1, 1.585, 0.19), up, fov: 22 },
};
const red = (k: number) => new Color(1, 0.055, 0.03).multiplyScalar(k);
export const BEACON = BEACONS.map((b) => v(...b)) as [Vector3, Vector3, Vector3];
const [b0, b1, b2] = BEACON;
export const LAMPS: Lamp[] = [
  spot(v(-1.0, 2.15, 1.15), v(0.2, 1.3, 0.1), new Color(8, 7.8, 7.6), 0.3, 0.85),
  spot(b0, v(-0.2, 1.1, 0), red(8), 0.06, 1.25),
  spot(b1, v(0.5, 0.9, -3.0), red(34), 0.06, 1.25),
  spot(b2, v(-0.6, 0.8, -8), red(38), 0.06, 1.25),
  spot(v(0.1, 1.5, -15.5), v(0.1, 1.2, 0), new Color(230, 76, 18), 0.6, 0.5),
  spot(v(0.7, 2.25, -2.3), v(0.3, 0.9, -1.2), new Color(9, 5.2, 2.2), 0.05, 1.2),
  spot(v(-0.2, 0.12, 2.2), v(0.2, 1.3, 0), new Color(0.4, 0.2, 0.2), 0.5, 1.2),
  spot(v(-6, 2.6, -6), v(0.6, 1, -4.5), new Color(26, 46, 95), 0.5, 0.75),
  spot(v(0.3, 1.8, -1.4), v(0.1, 1.2, -8), red(7), 0.4, 1.3),
];
