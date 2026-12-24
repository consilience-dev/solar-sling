import { clamp, pow } from '@/core/dmath';
import type { Dir, Point } from '../flight/index';

/** What a hit leaves on the thing that was hit, on numbers alone, so that every machine works out the same. */

const TUNING = {
  /** A hit at this speed, cu/s, leaves a scar of this radius, cu. */
  speed: 300,
  radius: 7,
  /** The energy of a hit goes with the square of its speed, and the hollow that it digs with the cube root of that. */
  growth: 2 / 3,
  /** How hot the place is at first, K: this much, and more for each cu/s, up to what a hit can heat it to. */
  heat: { least: 900, perSpeed: 7, most: 3200 },
  /** It cools by its own glow: after a while of many times this, s, its heat falls with the cube root of time. */
  glow: 0.5,
  /** What it cools down to, K. */
  cold: 250,
  /** So many of the latest are kept. */
  most: 8,
};

/** The place where a ship ran into something. It goes with that thing, and stays for the whole run. */
export interface Scar extends Point {
  /** What was hit: one of the rocks of the map, or one of its surfaces. The place is seen from the middle of the rock, or on the map. */
  rock?: number;
  surface?: number;
  /** Unit vector out of the thing there. */
  out: Dir;
  /** When it was hit, on the clock of the map, s. */
  t: number;
  /** How fast the ship came straight at it, cu/s. */
  speed: number;
}

/** How a ship first touched a ball: the way out of the ball there, and how fast it came straight at it. */
export interface FirstTouch {
  out: Dir;
  speed: number;
}

/**
 * A ship at `from`, seen from the middle of a ball, that moves by `step` and comes within `reach` of it. The speed is
 * in lengths of one step.
 */
export function firstTouch(
  [x, y, z]: Readonly<Dir>,
  [dx, dy, dz]: Readonly<Dir>,
  reach: number,
): FirstTouch {
  const long = Math.sqrt(dx * dx + dy * dy + dz * dz);
  // How far along its line it is nearest to the middle, and how far before that it comes in.
  const nearest = long > 0 ? -(x * dx + y * dy + z * dz) / long : 0;
  const miss = x * x + y * y + z * z - nearest * nearest;
  const before = Math.sqrt(Math.max(0, reach * reach - miss));
  const f = long > 0 ? clamp((nearest - before) / long, 0, 1) : 0;
  const at: Dir = [x + dx * f, y + dy * f, z + dz * f];
  const off = Math.sqrt(at[0] * at[0] + at[1] * at[1] + at[2] * at[2]);
  const out: Dir = off > 0 ? [at[0] / off, at[1] / off, at[2] / off] : [0, 1, 0];
  return { out, speed: Math.max(0, -(dx * out[0] + dy * out[1] + dz * out[2])) };
}

/** With one more. The list is new, so that a copy of a ship can share the old one. */
export const withScar = (scars: readonly Scar[], scar: Scar): readonly Scar[] => [
  ...scars.slice(1 - TUNING.most),
  scar,
];

/** Radius of the hollow, cu. */
export const scarRadius = ({ speed }: Pick<Scar, 'speed'>): number =>
  TUNING.radius * pow(speed / TUNING.speed, TUNING.growth);

/** How hot it still is at a time of the map, K. */
export function scarHeat({ speed, t }: Pick<Scar, 'speed' | 't'>, now: number): number {
  const { heat, glow, cold } = TUNING;
  const first = clamp(heat.least + heat.perSpeed * speed, 0, heat.most);
  return cold + (first - cold) * pow(1 + Math.max(0, now - t) / glow, -1 / 3);
}

/** No more than so many are ever kept. */
export const MOST_SCARS = TUNING.most;
