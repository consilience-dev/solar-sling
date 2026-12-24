import type { Vector3 } from 'three';
import { makeRng } from '@/core/prng';

/** A star field's data, in the layout of ../cruise/sky/stars.ts. */
export interface Field {
  /** Direction and -1 (or less) for a far star, or its cell and a random number for a near one. */
  star: Float32Array;
  /** Temperature, brightness, and the density at which it appears. */
  light: Float32Array;
}

/** Stars that the eye picks out lie at about this many light-years: the middle one, and the spread of its logarithm. */
const TUNING = { middleLy: 350, spread: 1, brightest: 4 };

/**
 * The same stars seen from `ly` light-years farther along `course`. Each has a distance of its own, so the nearest
 * ones have moved by several degrees and the rest hardly at all. Good for a few dozen light-years.
 */
export function moveStars(
  { star, light }: Field,
  ly: number,
  course: Vector3,
  seed: number,
): Field {
  const { middleLy, spread, brightest } = TUNING;
  const rng = makeRng(seed).fork('moved-stars');
  const out: Field = { star: star.slice(), light: light.slice() };
  for (let i = 0; i < star.length / 4; i++) {
    const away = middleLy * Math.exp(rng.normal(0, spread));
    const at = 4 * i;
    if (star[at + 3]! >= 0) {
      // A near star of the flight's own small field: a few are others now.
      if (rng.chance(ly / (ly + away))) out.star[at + 3] = rng.float();
      continue;
    }
    const x = star[at]! * away - course.x * ly;
    const y = star[at + 1]! * away - course.y * ly;
    const z = star[at + 2]! * away - course.z * ly;
    const now = Math.max(1e-3, Math.hypot(x, y, z));
    out.star.set([x / now, y / now, z / now], at);
    out.light[3 * i + 1] = light[3 * i + 1]! * Math.min(brightest, (away / now) ** 2);
  }
  return out;
}
