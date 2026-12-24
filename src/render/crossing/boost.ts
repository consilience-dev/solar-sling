import { Vector3 } from 'three';

/**
 * Relativity by the level. The level is the base-2 logarithm of the Doppler factor dead ahead, so `boost`, 2 to the
 * power of the level, is all that is needed. 1 minus the share of light speed is never formed: above level 12 a float
 * cannot hold it. The same sums are in ../shaders/relativity.glsl under REL_BOOST.
 */
export const boostOf = (level: number): number => 2 ** Math.max(0, level);

const across = new Vector3();

/** 1 + cos and 1 - cos of the angle between two unit vectors, exact near both ends. */
function halves(d: Vector3, course: Vector3): [plus: number, minus: number] {
  const along = d.dot(course);
  const small = across.copy(d).addScaledVector(course, -along).lengthSq() / (1 + Math.abs(along));
  return along > 0 ? [1 + along, small] : [small, 1 - along];
}

/** Where something is seen that lies in the direction `rest` for the galaxy. Fills and returns `out`. */
export function seenDirection(
  rest: Vector3,
  course: Vector3,
  boost: number,
  out: Vector3,
): Vector3 {
  const [plus, minus] = halves(rest, course);
  // `halves` leaves the part of `rest` that is square to the course in `across`.
  return out
    .copy(across)
    .addScaledVector(course, 0.5 * (plus * boost - minus / boost))
    .normalize();
}

/** Frequency seen over frequency sent, for light from the direction `rest`. */
export function dopplerOf(rest: Vector3, course: Vector3, boost: number): number {
  const [plus, minus] = halves(rest, course);
  return 0.5 * (plus * boost + minus / boost);
}
