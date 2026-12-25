import { derive, makeRng } from '@/core/prng';

/** What a rock is broken and struck by. The shader (glsl/rock-shape.glsl) turns it into a surface. */

export type Way = readonly [number, number, number];

export interface RockShape {
  seed: number;
  stretch: Way;
  /** Planes that cut the ball: the way each faces, and how far out it is. */
  cuts: { way: Way; at: number }[];
  /** Craters: where, how wide, radians, and how deep for their width. */
  holes: { way: Way; wide: number; deep: number }[];
}

const TUNING = {
  cuts: 34,
  large: { many: 9, at: [0.72, 0.9] },
  small: { at: [0.86, 1] },
  stretch: [
    [1.15, 1.45],
    [0.75, 0.95],
    [0.85, 1.1],
  ],
  hole: { widest: 0.5, wide: 0.045, first: 0.03, rest: 0.9, power: 1.05, deep: [0.14, 0.26] },
  /** A crater reaches this many times its width, with its lip and the wobble of its edge. */
  reach: 2.05,
} as const;

export const CUTS = TUNING.cuts;

export function rockShape(name: string, craters: number): RockShape {
  const rng = makeRng(derive(0, name));
  const between = ([a, b]: readonly [number, number]) => rng.range(a, b);
  const way = (): Way => {
    const v = [rng.normal(), rng.normal(), rng.normal()] as const;
    const k = 1 / Math.hypot(...v);
    return [v[0] * k, v[1] * k, v[2] * k];
  };
  const seed = rng.int(1, 1e9);
  const [x, y, z] = TUNING.stretch;
  const { widest, wide, first, rest, power, deep } = TUNING.hole;
  return {
    seed,
    stretch: [between(x), between(y), between(z)],
    cuts: Array.from({ length: TUNING.cuts }, (_, i) => ({
      way: way(),
      at: between(i < TUNING.large.many ? TUNING.large.at : TUNING.small.at),
    })),
    holes: Array.from({ length: craters }, (_, i) => ({
      way: way(),
      wide:
        Math.min(widest, wide / (first + (rest * (i + 1)) / craters) ** power) *
        rng.range(0.7, 1.2),
      deep: between(deep),
    })),
  };
}

/** The craters that can touch a round patch of the ball. */
export function holesNear(shape: RockShape, middle: Way, radius: number): RockShape['holes'] {
  return shape.holes.filter(({ way, wide }) => {
    const cos = way[0] * middle[0] + way[1] * middle[1] + way[2] * middle[2];
    return Math.acos(Math.min(1, Math.max(-1, cos))) < radius + wide * TUNING.reach;
  });
}

/** The same as faceWay in glsl/rock-face.glsl. */
export function faceWay(face: number, x: number, y: number): Way {
  const s = face % 2 === 0 ? 1 : -1;
  const a = Math.tan((x * Math.PI) / 4);
  const b = Math.tan((y * Math.PI) / 4);
  const k = 1 / Math.hypot(a, b, 1);
  if (face < 2) return [s * k, b * k, -s * a * k];
  if (face < 4) return [a * k, s * k, -s * b * k];
  return [s * a * k, b * k, s * k];
}
