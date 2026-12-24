import { cos, PI, sin, TAU } from '@/core/dmath';
import type { Dir, Point } from '../flight/index';

/**
 * Ways that repeat for ever, as plain data. The place on them follows from the time alone, so any moment of a flight can
 * be worked out without the ones before it, and every machine finds the same.
 */

/**
 * A true Kepler ellipse. The point it goes round is one of its focuses. `long` points from the middle of the ellipse to
 * where it comes closest, `wide` a quarter of the way on, and both are half as long as the ellipse is that way, cu.
 */
export interface Orbit {
  long: Dir;
  wide: Dir;
  /** How far from round it is, 0 (a circle) to below 1. */
  stretch: number;
  /** Once round, s. */
  seconds: number;
  /** Where it is at t = 0, as a share of its time since it was closest. */
  start: number;
}

/** A way that was worked out before the flight, with one place every so many seconds. After the last it stays there. */
export interface Track {
  every: number;
  /** x, y, z of each place, seen from where the thing is without it, cu. */
  places: number[];
}

/** What moves on orbits goes round the sum of them: a moon goes round its planet, and with it round their star. */
export interface Moves {
  orbits?: readonly Orbit[];
  track?: Track;
}

const TUNING = { rounds: 12 };

/** Adds to `out` where an orbit has taken what is on it. */
export function addOrbit({ long, wide, stretch, seconds, start }: Orbit, t: number, out: Dir): Dir {
  const turns = t / seconds + start;
  const mean = TAU * (turns - Math.floor(turns));
  // Kepler's equation, E - e sin E = M. From half a turn Newton's way always gets there.
  let angle = stretch > 0 ? PI : mean;
  for (let i = 0; i < TUNING.rounds && stretch > 0; i++) {
    angle -= (angle - stretch * sin(angle) - mean) / (1 - stretch * cos(angle));
  }
  const a = cos(angle) - stretch;
  const b = sin(angle);
  for (let i = 0; i < 3; i++) out[i] = out[i]! + long[i]! * a + wide[i]! * b;
  return out;
}

/** Adds to `out` how far a thing has moved from its place. Without orbits and track it stands still. */
export function addMoves({ orbits, track }: Moves, t: number, out: Dir): Dir {
  if (orbits) for (const orbit of orbits) addOrbit(orbit, t, out);
  if (track) addTrack(track, t, out);
  return out;
}

/** Smoothly through the places on either side, so that a coarse track has no corners. */
function addTrack({ every, places }: Track, t: number, out: Dir): void {
  const last = places.length / 3 - 1;
  const x = Math.min(last, Math.max(0, t / every));
  const i = Math.min(Math.floor(x), Math.max(0, last - 1));
  const f = x - i;
  const at = (k: number, axis: number) => places[Math.min(last, Math.max(0, k)) * 3 + axis]!;
  for (let axis = 0; axis < 3; axis++) {
    const [a, b] = [at(i, axis), at(i + 1, axis)];
    const from = i > 0 ? (b - at(i - 1, axis)) / 2 : b - a;
    const to = i + 1 < last ? (at(i + 2, axis) - a) / 2 : b - a;
    const g = 1 - f;
    out[axis] =
      out[axis]! +
      g * g * (1 + 2 * f) * a +
      f * f * (3 - 2 * f) * b +
      g * g * f * from -
      f * f * g * to;
  }
}

/** Where a thing with a place of its own is at a time. `out` is filled and returned. */
export function placeAt(thing: Readonly<Point> & Moves, t: number, out: Dir): Dir {
  out[0] = thing.x;
  out[1] = thing.y;
  out[2] = thing.z;
  return addMoves(thing, t, out);
}
