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
  /** Craters so young that pale rays of what they threw out still lie round them. */
  young: { way: Way; wide: number }[];
  /** How high its ridges are, against those of a rock that is seen from afar. */
  rough: number;
}

const TUNING = {
  cuts: 34,
  /** Of the planes, so many go deep. */
  deep: 9,
  hole: { first: 0.03, rest: 0.9, power: 1.05 },
  /** Of the craters this wide, one in so many is a deep pit, black but for its rim when the sun is low. */
  pits: { every: 3, wide: [0.02, 0.1], deep: [0.45, 0.8] },
  /** The lip of a crater is no higher than that of one this deep. */
  lip: 0.24,
  whole: {
    deepAt: [0.66, 0.88],
    at: [0.86, 1],
    widest: 0.5,
    rough: 1,
    wide: 0.045,
    deep: [0.14, 0.26],
    stretch: [
      [1.15, 1.45],
      [0.75, 0.95],
      [0.85, 1.1],
    ],
  },
  /** For one that a ship hits as a ball: broken and struck, and nowhere far from that ball. */
  round: {
    deepAt: [0.86, 0.95],
    at: [0.92, 1],
    widest: 0.36,
    rough: 0.85,
    wide: 0.045,
    deep: [0.1, 0.18],
    stretch: [
      [1, 1.04],
      [0.96, 1],
      [0.98, 1.02],
    ],
  },
  /** For one that is so large that its surface is ground to fly over: hills, not cliffs. */
  ground: {
    deepAt: [0.93, 1],
    at: [0.98, 1.08],
    widest: 0.085,
    rough: 0.22,
    wide: 0.018,
    deep: [0.2, 0.32],
    stretch: [
      [1.05, 1.15],
      [0.9, 0.98],
      [0.95, 1.05],
    ],
  },
  /** Young craters of ground, and how wide they are, radians. */
  young: { many: 32, wide: [0.009, 0.035] },
  /** A crater reaches this many times its width, with its lip and the wobble of its edge. */
  reach: 2.05,
  /** The farthest place of a round one is so far out, for a ball of 1, looked for in so many ways. */
  ball: { most: 1.06, ways: 3000 },
} as const;

export type RockKind = 'whole' | 'round' | 'ground';

export const CUTS = TUNING.cuts;
export const LIP = TUNING.lip;
export const YOUNG = TUNING.young.many;

export function rockShape(name: string, craters: number, kind: RockKind = 'whole'): RockShape {
  const own = TUNING[kind];
  const rng = makeRng(derive(0, name));
  const between = ([a, b]: readonly [number, number]) => rng.range(a, b);
  const way = (): Way => {
    const v = [rng.normal(), rng.normal(), rng.normal()] as const;
    const k = 1 / Math.hypot(...v);
    return [v[0] * k, v[1] * k, v[2] * k];
  };
  const seed = rng.int(1, 1e9);
  const [x, y, z] = own.stretch;
  const { widest, rough, wide, deep } = own;
  const { first, rest, power } = TUNING.hole;
  const stretch: Way = [between(x), between(y), between(z)];
  const cuts = Array.from({ length: TUNING.cuts }, (_, i) => ({
    way: way(),
    at: between(i < TUNING.deep ? own.deepAt : own.at),
  }));
  const holes = Array.from({ length: craters }, (_, i) => ({
    way: way(),
    wide:
      Math.min(widest, wide / (first + (rest * (i + 1)) / craters) ** power) * rng.range(0.7, 1.2),
    deep: between(deep),
  }));
  const { pits } = TUNING;
  if (kind !== 'ground') {
    const [from, to] = pits.deep;
    holes.forEach((hole, i) => {
      if (i % pits.every !== 0 || hole.wide < pits.wide[0] || hole.wide > pits.wide[1]) return;
      hole.deep = from + ((to - from) * (hole.deep - deep[0])) / (deep[1] - deep[0]);
    });
  }
  const [small, large] = TUNING.young.wide;
  const isYoung = ({ wide }: { wide: number }) => wide > small && wide < large;
  const shape: RockShape = {
    seed,
    rough,
    stretch,
    cuts,
    holes,
    young:
      kind === 'ground'
        ? holes
            .filter(isYoung)
            .filter((_, i) => i % 3 === 0)
            .slice(0, YOUNG)
        : [],
  };
  return kind === 'round' ? fitted(shape) : shape;
}

/** So many ways out of the middle, evenly spread. */
export function waysOut(many: number): Way[] {
  const turn = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: many }, (_, i) => {
    const y = 1 - (2 * i + 1) / many;
    const r = Math.sqrt(1 - y * y);
    return [r * Math.cos(turn * i), y, r * Math.sin(turn * i)];
  });
}

/** Where the surface is in one way out, for a rock of size 1. */
export function surfaceAt(shape: RockShape, way: Way): Way {
  const r = heightAt(shape, way);
  const [x, y, z] = shape.stretch;
  return [way[0] * r * x, way[1] * r * y, way[2] * r * z];
}

/** The same rock, as large as fits the ball that a ship hits. */
function fitted(shape: RockShape): RockShape {
  const { most, ways } = TUNING.ball;
  const far = Math.max(...waysOut(ways).map((way) => Math.hypot(...surfaceAt(shape, way))));
  const [x, y, z] = shape.stretch;
  const k = most / far;
  return { ...shape, stretch: [x * k, y * k, z * k] };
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

/** The ridges of the shader: how many layers, the first one's size and height, and how each next one differs. */
const RIDGE = { layers: 6, fine: 7, high: 0.03, finer: 2.1, lower: 0.54 } as const;
const BROKEN = 0.85;

/** The noise of glsl/rock-shape.glsl. */
function lumps(seed: number, x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const [u, v, w] = [smooth(x - i), smooth(y - j), smooth(z - k)];
  const corner = (a: number, b: number, c: number) => {
    let h =
      Math.imul(i + a, 374761393) ^
      Math.imul(j + b, 668265263) ^
      Math.imul(k + c, 1274126177) ^
      seed;
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 8) / 8388608 - 1;
  };
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const row = (b: number, c: number) => mix(corner(0, b, c), corner(1, b, c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}

/** How far the ground is from the middle, for a rock of size 1: the same sum as `rockAt` in the shader, without the grain. */
export function heightAt(shape: RockShape, [x, y, z]: Way): number {
  const { seed } = shape;
  const at = (k: number) => lumps(seed, x * k, y * k, z * k);
  let r = 1.06 + 0.16 * at(1.7);
  const rag = 0.03 * at(6) + 0.012 * at(17);
  for (const { way, at: out } of shape.cuts) {
    const d = x * way[0] + y * way[1] + z * way[2];
    if (d <= 0.2) continue;
    const cut = (out + rag) / d;
    if (cut < r) r += (cut - r) * BROKEN;
  }
  for (const { way, wide, deep } of shape.holes) {
    const apart = Math.hypot(x - way[0], y - way[1], z - way[2]);
    const d = (2 * Math.asin(Math.min(1, apart / 2))) / wide;
    if (d > 1.7) continue;
    const wob = d * (1 + 0.16 * lumps(seed, x * 9 + wide * 90, y * 9, z * 9));
    const bowl = wob < 1 ? wob * wob - 1 : 0;
    const lip = 0.32 * Math.exp(-(((wob - 1) / 0.2) ** 2));
    r += (bowl * deep + lip * Math.min(deep, TUNING.lip)) * wide;
  }
  let [f, a] = [RIDGE.fine, RIDGE.high * shape.rough];
  let [p, q, s] = [x, y, z];
  for (let k = 0; k < RIDGE.layers; k++) {
    r += a * (0.55 - Math.abs(lumps(seed, p * f + k * 9, q * f, s * f)));
    [p, q, s] = [0.36 * p - 0.8 * q + 0.48 * s, 0.48 * p + 0.6 * q + 0.64 * s, -0.8 * p + 0.6 * s];
    f *= RIDGE.finer;
    a *= RIDGE.lower;
  }
  return r;
}
