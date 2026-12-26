import { Color } from 'three';
import { spot, type View, v } from './crew-view';
import type { Lamp } from './develop';
import { END } from './passage';

/** The run for the hangar in the six-sided passage: where the camera stands, and its lamps. */
const up = v(0.05, 1, 0);
export const RUN_VIEWS: Record<string, View> = {
  'story-run': { eye: v(-0.5, 1.3, 2.05), at: v(-0.06, 1.33, 0), up, fov: 40 },
  'story-run-face': { eye: v(-0.12, 1.56, 1.5), at: v(0.1, 1.55, 0.15), up, fov: 23 },
};
/** Where a ceiling panel has burst and throws sparks. */
export const BURST = v(0.62, 2.42, -3.1);
/** The fire that follows them. */
export const FIRE = v(0, 1.2, END + 3.4);
/** The turning alarm lamps are the passage's own. */
export const runLamps = (beacons: ReturnType<typeof v>[]): Lamp[] => {
  const red = (k: number) => new Color(1, 0.1, 0.055).multiplyScalar(k);
  return [
    spot(v(-1.25, 2.15, 1.05), v(0.2, 1.3, 0.1), new Color(10.5, 10, 9.6), 0.25, 0.85),
    spot(v(0.9, 2.2, -1.1), v(0.2, 1.4, 0), red(14), 0.35, 1.35),
    spot(v(0, 2.38, -6), v(0, 0, -6.01), red(4.5), 0.35, 1.35),
    spot(v(0, 2.38, -10.8), v(0, 0, -10.81), red(4.5), 0.35, 1.35),
    spot(v(0, 1.5, FIRE.z + 0.8), v(0, 1.2, 0), new Color(210, 72, 18), 0.6, 0.55),
    spot(BURST, v(0.2, 0.9, -1.8), new Color(9, 5.2, 2.2), 0.05, 1.2),
    spot(v(-0.2, 0.12, 2.3), v(0.2, 1.3, 0), new Color(0.5, 0.16, 0.14), 0.5, 1.2),
    spot(v(-6, 0.9, -1.6), v(0.8, 1.4, -2.2), new Color(30, 48, 80), 0.7, 0.62),
    ...beacons
      .slice(0, 3)
      .map((b) => spot(b, v(-b.x * 0.4, 0.8, b.z - 0.8), new Color(12, 0.6, 0.3), 0.05, 1.25)),
  ];
};
