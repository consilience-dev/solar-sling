import type { Vector3 } from 'three';

/** Moves a place that is nearer to a middle than `least` straight away from it, to that distance. */
export function pushOut(place: Vector3, middle: Vector3, least: number): void {
  const far = place.distanceTo(middle);
  if (far >= least || far === 0) return;
  place
    .sub(middle)
    .multiplyScalar(least / far)
    .add(middle);
}
