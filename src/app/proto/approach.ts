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
  /** Seconds between two looks, and places of the way that are worked out in a frame: 48 steps, about 1 ms. */
  every: 0.15,
  places: 8,
};

type Place = Pick<momentum.PathPoint, 'x' | 'y' | 'z' | 'seconds'>;

/** The way ahead with hands off. Where nothing pulls at the ship it is a straight line, which costs nothing. */
function wayAhead(s: Readonly<momentum.Flight>, seconds: number): Iterable<Place> {
  if (s.leg.mist?.length || s.leg.pulls?.length) return momentum.flyAhead(s, seconds);
  const { x, y, z, vx, vy, vz } = s;
  return [
    { x, y, z, seconds: 0 },
    { x: x + vx * seconds, y: y + vy * seconds, z: z + vz * seconds, seconds },
  ];
}

/**
 * True when the ship is about to pass beside the ring and full thrust can no longer change that. It is the
 * moment for a stall, or for a dodge. It pauses after each place of the way, so that a frame does only a part.
 */
function* judge(
  s: Readonly<momentum.Flight>,
  ring: Readonly<momentum.FlightGate>,
): Generator<void, boolean> {
  const { x, y, z, radius, normal: [nx, ny, nz] = [0, 0, 1] } = ring;
  const speed = Math.hypot(s.vx, s.vy, s.vz);
  const to = [x - s.x, y - s.y, z - s.z] as const;
  const distance = Math.hypot(...to);
  if (speed < TUNING.still) return false;
  if ((to[0] * s.vx + to[1] * s.vy + to[2] * s.vz) / (distance * speed) < TUNING.toward)
    return false;
  if (distance / speed > 2 * TUNING.horizon) return false;
  // The ship flies on while this pauses, so it is read only here.
  const thrust = s.tuning.thrust * (s.isDry ? s.tuning.reserveThrust : 1);

  /** How far a place is in front of the ring's disc, or behind it. */
  const height = (p: Place): number => (p.x - x) * nx + (p.y - y) * ny + (p.z - z) * nz;
  let a: Place | null = null;
  for (const b of wayAhead(s, TUNING.horizon)) {
    const from = a ? height(a) : 0;
    const till = height(b);
    if (a && from * till <= 0 && from !== till) {
      const share = from / (from - till);
      const at = (p: number, q: number): number => p + (q - p) * share;
      const aside = Math.hypot(at(a.x, b.x) - x, at(a.y, b.y) - y, at(a.z, b.z) - z);
      const missing = aside - (radius - SHIP_RADIUS_CU);
      const pushing = Math.max(0, at(a.seconds, b.seconds) - TUNING.turning);
      return missing > 0.5 * thrust * pushing * pushing;
    }
    a = b;
    yield;
  }
  return false;
}

/** The whole judgement at once. */
export function isTooLate(
  s: Readonly<momentum.Flight>,
  ring: Readonly<momentum.FlightGate>,
): boolean {
  const look = judge(s, ring);
  for (;;) {
    const { done, value } = look.next();
    if (done) return value;
  }
}

/** Looks again and again while the ship flies, a little in each frame, and says what the last whole look said. */
export class Approach {
  isTooLate = false;
  private ring: Readonly<momentum.FlightGate> | null = null;
  private look: Generator<void, boolean> | null = null;
  private since = 0;

  /** Null for the ring while there is none to fly to. */
  update(
    s: Readonly<momentum.Flight>,
    ring: Readonly<momentum.FlightGate> | null,
    dt: number,
  ): boolean {
    this.since += dt;
    if (ring !== this.ring || !ring) {
      this.ring = ring;
      this.look = null;
      this.isTooLate = false;
      this.since = TUNING.every;
    }
    if (ring && !this.look && this.since >= TUNING.every) {
      this.since = 0;
      this.look = judge(s, ring);
    }
    for (let i = 0; i < TUNING.places && this.look; i++) {
      const { done, value } = this.look.next();
      if (!done) continue;
      this.isTooLate = value;
      this.look = null;
    }
    return this.isTooLate;
  }
}
