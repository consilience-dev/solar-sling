/** Tells a pilot, while there is still time, that the engine alone will not bring the ship through the next ring. */

import { SHIP_RADIUS_CU } from '@/contracts/units';
import { momentum } from '@/sim';

const TUNING = {
  /** Nothing is said earlier than this many seconds before the ring. */
  horizon: 3,
  /** Seconds to turn the nose to where it must push. */
  turning: 0.45,
  /** A ship whose way leads farther aside of the ring than this is not on its way to it: 50 degrees, as a cosine. */
  toward: 0.64,
  /** Slower than this it is not on its way anywhere, cu/s. */
  still: 30,
};

type Place = Pick<momentum.PathPoint, 'x' | 'y' | 'z' | 'seconds'>;

/** The way ahead with hands off. Where nothing pulls at the ship it is a straight line, which costs nothing. */
function wayAhead(s: Readonly<momentum.Flight>, seconds: number): Place[] {
  if (s.leg.mist?.length || s.leg.pulls?.length) return momentum.predictPath(s, seconds);
  const { x, y, z, vx, vy, vz } = s;
  return [
    { x, y, z, seconds: 0 },
    { x: x + vx * seconds, y: y + vy * seconds, z: z + vz * seconds, seconds },
  ];
}

/**
 * True when the ship is about to pass beside the ring and full thrust can no longer change that. It is the
 * moment for a stall, or for a dodge.
 */
export function isTooLate(
  s: Readonly<momentum.Flight>,
  ring: Readonly<momentum.FlightGate>,
): boolean {
  const { x, y, z, radius, normal: [nx, ny, nz] = [0, 0, 1] } = ring;
  const speed = Math.hypot(s.vx, s.vy, s.vz);
  const to = [x - s.x, y - s.y, z - s.z] as const;
  const distance = Math.hypot(...to);
  if (speed < TUNING.still) return false;
  if ((to[0] * s.vx + to[1] * s.vy + to[2] * s.vz) / (distance * speed) < TUNING.toward)
    return false;
  if (distance / speed > 2 * TUNING.horizon) return false;

  const way = wayAhead(s, TUNING.horizon);
  /** How far a place is in front of the ring's disc, or behind it. */
  const height = (p: Place): number => (p.x - x) * nx + (p.y - y) * ny + (p.z - z) * nz;
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1]!, way[i]!];
    const [from, till] = [height(a), height(b)];
    if (from * till > 0 || from === till) continue;
    const share = from / (from - till);
    const at = (p: number, q: number): number => p + (q - p) * share;
    const aside = Math.hypot(at(a.x, b.x) - x, at(a.y, b.y) - y, at(a.z, b.z) - z);
    const missing = aside - (radius - SHIP_RADIUS_CU);
    const pushing = Math.max(0, at(a.seconds, b.seconds) - TUNING.turning);
    const thrust = s.tuning.thrust * (s.isDry ? s.tuning.reserveThrust : 1);
    return missing > 0.5 * thrust * pushing * pushing;
  }
  return false;
}
