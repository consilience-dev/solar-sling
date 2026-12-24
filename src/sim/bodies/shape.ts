import { cos, PI, sin, TAU } from '@/core/dmath';
import { lobeOf } from './laws';
import type { Body } from './types';

/**
 * The shape of a star that another one pulls at: the surface on which the pulls of both and the push outward of the
 * turning add up to the same everywhere (Roche). Lengths are in radii of a ball of the same size. The other star is at
 * (apart, 0, 0) with `ratio` times the mass, and they turn about z.
 */
export interface Shape {
  apart: number;
  ratio: number;
  /** Of the sum, on the surface. */
  level: number;
  /** The farthest point of the surface. */
  farthest: number;
  /** The surface ends here toward the other star. Two that share a skin meet at this place. */
  neck: number;
}

const TUNING = {
  ...{ turns: 40, rings: 24, corners: 32, rounds: 40, over: 0.985, lap: 1.02 },
  /** A star is drawn out by another nearer than so many of its radii. */
  tide: 7,
  /** Two that fill their shares to so much flow into each other. */
  full: 0.99,
  /** Its skin is looked at in so many places when it is filled with balls, and so many middles are tried for each. */
  skin: 72,
  tries: 160,
  /** The skin of the balls may be so far over or under the true one, radii. No more than so many are used. */
  gap: 0.013,
  balls: 10,
};
const SOFT = new Set<Body['kind']>(['star', 'whiteDwarf', 'brownDwarf']);

const long = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

export function sumAt(x: number, y: number, z: number, apart: number, ratio: number): number {
  const spin = (1 + ratio) / (apart * apart * apart);
  const middle = (apart * ratio) / (1 + ratio);
  return (
    1 / long(x, y, z) +
    ratio / long(x - apart, y, z) +
    0.5 * spin * ((x - middle) * (x - middle) + y * y)
  );
}

/** From the middle toward the other star, the place where the two pulls cancel. */
export function saddle(apart: number, ratio: number): number {
  let [lo, hi] = [0.01 * apart, 0.99 * apart];
  const slope = (x: number) =>
    sumAt(x + 1e-5 * apart, 0, 0, apart, ratio) - sumAt(x - 1e-5 * apart, 0, 0, apart, ratio);
  for (let i = 0; i < TUNING.turns; i++) {
    const x = (lo + hi) / 2;
    if (slope(x) < 0) lo = x;
    else hi = x;
  }
  return (lo + hi) / 2;
}

/** How far out the surface is in a direction. */
function outTo(level: number, dir: readonly number[], most: number, apart: number, ratio: number) {
  let [lo, hi] = [1e-3, most];
  for (let i = 0; i < TUNING.rounds; i++) {
    const r = (lo + hi) / 2;
    if (sumAt(dir[0]! * r, dir[1]! * r, dir[2]! * r, apart, ratio) > level) lo = r;
    else hi = r;
  }
  return lo;
}

/**
 * The surface that holds as much as a ball of radius 1, or the largest there is before the star flows over. With
 * `isShared` it does flow over, and is one skin with the other star's: cut where the two pulls cancel.
 */
export function shapeOf(apart: number, ratio: number, isShared = false): Shape {
  const { rings, corners, rounds } = TUNING;
  const neck = saddle(apart, ratio);
  const spill = sumAt(neck, 0, 0, apart, ratio);
  const dirs: number[][] = [];
  for (let i = 0; i < rings; i++)
    for (let k = 0; k < corners; k++) {
      const x = -1 + (2 * i + 1) / rings;
      const s = Math.sqrt(1 - x * x);
      const a = (TAU * k) / corners;
      dirs.push([x, s * cos(a), s * sin(a)]);
    }
  const holds = (level: number) =>
    dirs.reduce((sum, d) => {
      const r = outTo(level, d, neck, apart, ratio);
      return sum + r * r * r;
    }, 0) / dirs.length;
  let level = spill * (isShared ? TUNING.over : 1.0005);
  if (!isShared && holds(level) > 1) {
    let [lo, hi] = [level, 3 + 2 * ratio + spill];
    for (let i = 0; i < rounds; i++) {
      level = (lo + hi) / 2;
      if (holds(level) > 1) lo = level;
      else hi = level;
    }
  }
  if (!isShared) {
    const farthest = outTo(level, [1, 0, 0], neck, apart, ratio);
    return { apart, ratio, level, farthest, neck: 2 * farthest };
  }
  // The widest place of the cut.
  let [lo, hi] = [0, neck / 2];
  for (let i = 0; i < rounds; i++) {
    const y = (lo + hi) / 2;
    if (sumAt(neck, y, 0, apart, ratio) > level) lo = y;
    else hi = y;
  }
  // Each goes a little into the other, so that no slit shows between them.
  const end = neck * TUNING.lap;
  return { apart, ratio, level, farthest: long(end, lo, 0) * TUNING.lap, neck: end };
}

/** How far out the surface is on the way to a place, which is seen from the middle in the axes of the shape. */
export function surfaceTo(
  { level, farthest, apart, ratio }: Shape,
  x: number,
  y: number,
  z: number,
): number {
  const far = long(x, y, z);
  if (far === 0) return farthest;
  return outTo(level, [x / far, y / far, z / far], farthest, apart, ratio);
}

interface Star {
  body: Body;
  /** In the same unit as the way between the two. */
  radius: number;
}

const isFull = (own: Star, other: Star, apart: number) =>
  own.radius >= TUNING.full * apart * lobeOf(own.body.mass / other.body.mass);

/** The shape of one of a pair, or null if it is as good as a ball. The picture and the rocks both go by it. */
export function tideOf(own: Star, other: Star, apart: number): Shape | null {
  if (!SOFT.has(own.body.kind) || apart / own.radius >= TUNING.tide) return null;
  const isShared = isFull(own, other, apart) && isFull(other, own, apart);
  return shapeOf(apart / own.radius, other.body.mass / own.body.mass, isShared);
}

/** A ball on the line to the other star: how far from the middle, and how large. */
export interface Ball {
  at: number;
  radius: number;
}

/**
 * Balls that fill a shape, for whatever can only hit balls. The first is round its middle. A drawn-out star
 * is a little flatter over its poles than along its orbit, and they go by the middle between the two.
 */
export function ballsIn(shape: Shape): Ball[] {
  const { skin, tries, gap, balls: most } = TUNING;
  const places: [x: number, y: number][] = [];
  for (let i = 0; i <= skin; i++) {
    const angle = (PI * i) / skin;
    const [c, s] = [cos(angle), sin(angle)];
    const r = (surfaceTo(shape, c, s, 0) + surfaceTo(shape, c, 0, s)) / 2;
    // What lies past the neck is inside the other star.
    if (r * c < shape.neck) places.push([r * c, r * s]);
  }
  const fit = (at: number): Ball => ({
    at,
    radius: gap + places.reduce((least, [x, y]) => Math.min(least, long(x - at, y, 0)), 2),
  });
  const balls = [fit(0)];
  const left = ({ at, radius }: Ball) => places.map(([x, y]) => long(x - at, y, 0) - radius);
  let bare = left(balls[0]!);
  while (balls.length < most && Math.max(...bare) > gap) {
    // The one that leaves the least of the skin bare, all places counted that are still too far out.
    let best = balls[0]!;
    let bareWith = bare;
    let least = Number.POSITIVE_INFINITY;
    const [back, front] = [places.at(-1)![0], places[0]![0]];
    for (let k = 1; k < tries; k++) {
      const ball = fit(back + ((front - back) * k) / tries);
      const next = left(ball).map((d, i) => Math.min(d, bare[i]!));
      const sum = next.reduce((all, d) => all + Math.max(0, d - gap), 0);
      if (sum >= least) continue;
      [best, bareWith, least] = [ball, next, sum];
    }
    balls.push(best);
    bare = bareWith;
  }
  return balls;
}
