import type { CruisePose } from './pose';

const TUNING = {
  /** Seconds before arrival at which a hazard starts to leave the place where it appears, and ends. */
  from: 10,
  to: 6,
  /** Smallest share of the course speed along z, so that a sideways ship does not divide by zero. */
  minForward: 0.2,
};

/**
 * How much of the aberration a planet or cloud still shows, 1 to 0.
 *
 * Far away everything is drawn where a moving crew would see it, crowded toward the direction of
 * travel. Rings, outlines and collisions are at the true place, so a hazard has to be there too by
 * the time the player steers around it. `z` is in world axes, `speed` in cu per real second.
 */
export function bendShare(pose: CruisePose, z: number, speed: number): number {
  const along = (pose.position.z - z) / Math.max(TUNING.minForward, -pose.heading.z);
  const seconds = along / Math.max(speed, 1);
  const t = Math.min(1, Math.max(0, (seconds - TUNING.to) / (TUNING.from - TUNING.to)));
  return t * t * (3 - 2 * t);
}

/** Speed whose aberration is that share of the full one. Sharing out rapidity keeps the move even. */
export const sharedBeta = (beta: number, share: number): number =>
  Math.tanh(Math.atanh(beta) * share);
