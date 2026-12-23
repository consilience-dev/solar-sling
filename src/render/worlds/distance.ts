/**
 * How large a heavy body looks from where the eye is. It is one body at every distance. Down from `exact` everything is
 * where it is and to scale. Above it the way to the body is stretched, more and more, so that a flight of seconds goes
 * from a point of light to a world that fills the sky, and back. The picture is that of a true sphere farther away. The
 * body keeps its true direction, and is drawn inside its true surface, so nothing is ever hidden by it, or seen in front
 * of it, that should not be.
 */
export interface Reach {
  /** Height over the ground, in cu, below which nothing is stretched. */
  exact: number;
  /** Above that, the height at which the way looks twice as long as it is. */
  double: number;
  /** How the stretch grows with height, at least 1. 0 turns it off. */
  power: number;
}

/** The distance from its middle at which a body of this radius seems to be. Never less than the true one. */
export function seenDistance(distance: number, radius: number, reach: Reach): number {
  const above = Math.max(0, distance - radius - reach.exact);
  if (reach.power === 0) return distance;
  return distance + above * (above / reach.double) ** reach.power;
}

/** The radius to draw it with at its true place, so that it covers what a body at `seenDistance` would. */
export function drawnRadius(distance: number, radius: number, reach: Reach): number {
  return (radius * distance) / seenDistance(distance, radius, reach);
}

/** Half the angle it covers in the sky, rad. */
export function halfAngle(distance: number, radius: number, reach: Reach): number {
  return Math.asin(Math.min(1, radius / seenDistance(distance, radius, reach)));
}
