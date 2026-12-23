/**
 * Where the ship's drift takes it with hands off: which things on the way it will take, and whether the engine alone
 * can still bring it through the next ring.
 */

import { SHIP_RADIUS_CU } from '@/contracts/units';
import type { momentum } from '@/sim';
import type { Point } from '@/sim/flight';
import { flyAhead, isThrough, type PathPoint, predictPath } from '@/sim/map';

const TUNING = {
  /** The way is flown this many seconds ahead, so nothing is said earlier. */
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

type Place = Pick<PathPoint, 'x' | 'y' | 'z' | 'seconds'>;
type Flight = Readonly<momentum.Flight>;

/** What the drift will take, as indexes into the lists of the course. */
export interface Taken {
  wisps: number[];
  orbs: number[];
  gates: number[];
}

/** The whole way ahead at once. */
export const wayAhead = (s: Flight): Place[] => predictPath(s, TUNING.horizon);

/** Thrust that the ship has now, cu/s². */
const thrustOf = ({ tuning, isDry }: Flight): number =>
  tuning.thrust * (isDry ? tuning.reserveThrust : 1);

/**
 * True when the ship is about to pass beside the ring and full thrust can no longer change that. It is the
 * moment for a stall, or for a dodge. `way` began at the ship as it is in `s`.
 */
export function isTooLate(
  s: Flight,
  ring: Readonly<momentum.FlightGate>,
  way: readonly Place[] = wayAhead(s),
): boolean {
  const { x, y, z, radius, normal: [nx, ny, nz] = [0, 0, 1] } = ring;
  const speed = Math.hypot(s.vx, s.vy, s.vz);
  const to = [x - s.x, y - s.y, z - s.z] as const;
  const distance = Math.hypot(...to);
  if (speed < TUNING.still) return false;
  if ((to[0] * s.vx + to[1] * s.vy + to[2] * s.vz) / (distance * speed) < TUNING.toward)
    return false;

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
    return missing > 0.5 * thrustOf(s) * pushing * pushing;
  }
  return false;
}

/** Whether the way comes as near to a place as `reach`. */
function passes(way: readonly Place[], { x, y, z }: Point, reach: number): boolean {
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1]!, way[i]!];
    const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
    const long = dx * dx + dy * dy + dz * dz;
    const along = long > 0 ? ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / long : 0;
    const t = Math.min(1, Math.max(0, along));
    if (Math.hypot(a.x + t * dx - x, a.y + t * dy - y, a.z + t * dz - z) < reach) return true;
  }
  return false;
}

/** Everything still there that the way goes through. */
export function takenOn(way: readonly Place[], s: Flight): Taken {
  const { leg, tuning } = s;
  const near = (list: readonly Point[], taken: ArrayLike<number>, reach: number) =>
    list.flatMap((it, i) => (!taken[i] && passes(way, it, reach) ? [i] : []));
  const isCrossed = (ring: momentum.FlightGate): boolean =>
    way.some((b, i) => {
      const a = way[i - 1];
      return a !== undefined && isThrough(b, [a.x, a.y, a.z], ring);
    });
  return {
    wisps: near(leg.wisps, s.wispTaken, tuning.wispReach),
    orbs: near(leg.orbs, s.orbTaken, tuning.orbReach),
    gates: leg.gates.flatMap((ring, i) => (!s.gateTaken[i] && isCrossed(ring) ? [i] : [])),
  };
}

const NOTHING: Taken = { wisps: [], orbs: [], gates: [] };

/** Looks again and again while the ship flies, a little in each frame, and holds what the last whole look found. */
export class Ahead {
  isTooLate = false;
  taken: Readonly<Taken> = NOTHING;
  private flight: Flight | null = null;
  private ring: Readonly<momentum.FlightGate> | null = null;
  private work: Generator<Place> | null = null;
  private way: Place[] = [];
  /** The ship as it was where the way begins. */
  private start: Flight | null = null;
  private since = 0;

  /** Null for the flight while nothing flies, and for the ring where there is none. */
  update(flight: Flight | null, ring: Readonly<momentum.FlightGate> | null, dt: number): void {
    this.since += dt;
    if (flight !== this.flight) {
      this.flight = flight;
      this.work = null;
      this.taken = NOTHING;
      this.since = TUNING.every;
    }
    if (ring !== this.ring || !flight) {
      this.ring = ring;
      this.isTooLate = false;
    }
    if (!flight) return;
    if (!this.work && this.since >= TUNING.every) {
      this.since = 0;
      this.way = [];
      this.start = { ...flight };
      this.work = flyAhead(flight, TUNING.horizon);
    }
    for (let i = 0; i < TUNING.places && this.work; i++) {
      const { done, value } = this.work.next();
      if (!done) {
        this.way.push(value);
        continue;
      }
      this.work = null;
      this.isTooLate = ring !== null && isTooLate(this.start!, ring, this.way);
      // What was taken meanwhile is in the lists, which the copy shares with the flight.
      this.taken = takenOn(this.way, this.start!);
    }
  }
}
