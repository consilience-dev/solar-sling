import { bodies } from '@/sim';
import type { Member } from '../types';

/**
 * Light is bent as round a hole without spin, whose dark disc is nearly as large as that of a spinning one of the same
 * mass. So the picture goes by the horizon it would have without spin, and the gas is measured in that.
 */
export function drawnHole({ body, radius }: Member) {
  const still = bodies.horizonOf(body.mass);
  const { disc } = body;
  return {
    /** cu. */
    horizon: (radius * still) / body.radius,
    gas: disc ? { inner: disc.inner / still, outer: disc.outer / still, tempK: disc.kelvin } : null,
  };
}
