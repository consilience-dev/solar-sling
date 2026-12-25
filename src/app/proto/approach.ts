/**
 * Where the ship's drift takes it with hands off: which things on the way it will take, and how it comes to the
 * next ring.
 */

import { momentum } from '@/sim';
import type { Point } from '@/sim/flight';
import { flyAhead, isThrough, type PathPoint, predictPath, type RingAim, ringAim } from '@/sim/map';

const TUNING = {
  /** The way is flown this many seconds ahead, so nothing is said earlier. */
  horizon: 3,
  /** A ship whose way leads farther aside of the ring than this is not on its way to it: 50 degrees, as a cosine. */
  toward: 0.64,
  /** Slower than this it is not on its way anywhere, cu/s. */
  still: 30,
  /** Thinner mist than this holds no speed against the engine. */
  thick: 0.3,
  /** Mist that flows no faster than this rests, cu/s. */
  rests: 10,
  /** Seconds between two looks, and places of the way that are worked out in a frame: 48 steps, about 1 ms. */
  every: 0.15,
  places: 8,
};

type Flight = Readonly<momentum.Flight>;

/** What the drift will take, as indexes into the lists of the course. */
export interface Taken {
  wisps: number[];
  orbs: number[];
  gates: number[];
}

/** The whole way ahead at once. */
export const wayAhead = (s: Flight): PathPoint[] => predictPath(s, TUNING.horizon);

/** Whether the ship moves toward a ring at all, however wide of it. */
export function isOnWay(s: Flight, ring: Readonly<Point>): boolean {
  const speed = Math.hypot(s.vx, s.vy, s.vz);
  const to = [ring.x - s.x, ring.y - s.y, ring.z - s.z] as const;
  const along = (to[0] * s.vx + to[1] * s.vy + to[2] * s.vz) / speed;
  return speed >= TUNING.still && along >= TUNING.toward * Math.hypot(...to);
}

/** `line` goes through the ring, `steer` still can, and `fast` can no longer. */
export type Approach = momentum.Approach;

/**
 * How the ship comes to a ring: null while it is not on its way there, so that nobody is warned of a ring that they
 * turned away from. `fast` is the moment for a stall or a dodge. `way` began at the ship as it is in `s`.
 */
export function approachTo(
  s: Flight,
  ring: Readonly<momentum.FlightGate>,
  way: readonly PathPoint[] = wayAhead(s),
): Approach | null {
  if (!isOnWay(s, ring)) return null;
  return momentum.approachTo(s, ring, way);
}

/**
 * The same while the ship swings on its sling, for the way it would take if it let go now: `line` is the moment for
 * that, and until then the swing goes on. The way sweeps round so fast that this is asked in every frame, so it is
 * taken as straight.
 */
export function letGoAt(s: Flight, ring: Readonly<momentum.FlightGate>): Approach {
  return approachTo(s, ring, straight(s)) === 'line' ? 'line' : 'steer';
}

function straight(s: Flight): PathPoint[] {
  const at = (seconds: number): PathPoint => ({
    x: s.x + s.vx * seconds,
    y: s.y + s.vy * seconds,
    z: s.z + s.vz * seconds,
    seconds,
  });
  return [at(0), at(TUNING.horizon)];
}

/** Whether the way comes as near to a place as `reach`. */
function passes(way: readonly PathPoint[], { x, y, z }: Point, reach: number): boolean {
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
export function takenOn(way: readonly PathPoint[], s: Flight): Taken {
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
  /** How the ship comes to the ring. */
  approach: Approach | null = null;
  taken: Readonly<Taken> = NOTHING;
  private flight: Flight | null = null;
  private ring: Readonly<momentum.FlightGate> | null = null;
  private work: Generator<PathPoint> | null = null;
  private way: PathPoint[] = [];
  /** The ship as it was where the way begins. */
  private start: Flight | null = null;
  private since = 0;
  /** The last way that was looked at to its end, and the flight's clock where it began, s. */
  private flown: { places: readonly PathPoint[]; from: number } | null = null;

  /** Null for the flight while nothing flies, and for the ring where there is none. */
  update(flight: Flight | null, ring: Readonly<momentum.FlightGate> | null, dt: number): void {
    this.since += dt;
    if (flight !== this.flight) {
      this.flight = flight;
      this.work = null;
      this.taken = NOTHING;
      this.flown = null;
      this.since = TUNING.every;
    }
    if (ring !== this.ring || !flight) {
      this.ring = ring;
      this.approach = null;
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
      this.flown = { places: this.way, from: this.start!.seconds };
      this.approach = ring && approachTo(this.start!, ring, this.way);
      // What was taken meanwhile is in the lists, which the copy shares with the flight.
      this.taken = takenOn(this.way, this.start!);
    }
    if (flight.sling) this.approach = ring && letGoAt(flight, ring);
  }

  /**
   * The charge that the ship will have so many seconds from now with hands off, or null before the first look. Beyond
   * what was looked at the light is taken to stay as it is at the end of that. On the way out it gets less.
   */
  chargeIn(s: Flight, seconds: number): number | null {
    const { flown } = this;
    const at = s.seconds - (flown?.from ?? 0) + seconds;
    const [before, last] = flown?.places.slice(-2) ?? [];
    if (!before || !last) return null;
    const there = flown!.places.find((place) => place.seconds >= at);
    if (there) return there.charge ?? null;
    const [from, to] = [before.charge ?? 0, last.charge ?? 0];
    const rate = Math.max(0, (to - from) / (last.seconds - before.seconds));
    return to + rate * (at - last.seconds);
  }

  /** In how many seconds the ship runs into the middle of a whirlpool with hands off, or null. */
  whirlpoolIn(s: Flight): number | null {
    const { flown } = this;
    const last = flown?.places.at(-1);
    return last?.isGas ? Math.max(0, flown!.from + last.seconds - s.seconds) : null;
  }

  /**
   * Where the ship crosses the plane of a ring with hands off, as it moves at this moment, or null. On the sling it is
   * for letting go now. In mist that rests the engine holds the speed that the mist takes, so while it burns there the
   * ship goes on as it moves: with hands off it would be nearly stopped, and be told twice the seconds.
   */
  aimAt(s: Flight, ring: Readonly<momentum.FlightGate>): RingAim | null {
    const { horizon } = TUNING;
    const isHeld = s.thrusting && s.mist > TUNING.thick && Math.hypot(...s.gas) < TUNING.rests;
    if (s.sling || isHeld) return ringAim(s, ring, { places: straight(s), horizon });
    const { flown } = this;
    if (!flown) return null;
    return ringAim(s, ring, { places: flown.places, horizon }, s.seconds - flown.from);
  }
}
