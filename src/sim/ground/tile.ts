import { tan } from '@/core/dmath';
import { forestAt } from './forest';
import type { Ground } from './ground';
import { type PaintSpec, paint } from './paint';

/**
 * A planet's ground in square pieces. Six squares wrap the ball, and each piece has four children of half its size, down
 * to pieces a few steps wide. Every piece has the same number of points, so that ground costs the same to draw from any
 * height. A piece also knows how its parent shows the same ground, so that a picture can glide from the one to the other.
 */
export const TILE = {
  /** Steps along one side of a piece: a power of two. */
  steps: 64,
  /** How deep the skirts round a piece hang down, in its own steps. They hide the seams between neighbours. */
  skirt: 3,
  /** Water this deep, in steps, counts as wholly water between two points: the shore line is drawn from it. */
  shore: 0.25,
  sun: {
    /** The way to the sun is asked at this many places along a side for far shadows, and at every point for near ones. */
    places: 16,
    /** The first distance of the far ones, in steps, and how the next ones grow. */
    from: 5,
    grow: 1.62,
    /** The points along the way, seen from the place, are so wide, as a share of their distance. */
    blur: 0.2,
    near: [0.7, 1.4, 2.2, 3.2, 4.4] as const,
    /** Half the width of a shadow's soft edge, as a slope. The sun is a disc, and the dust scatters. */
    soft: 0.03,
    /** No mountain stands higher than this over the ground, m. */
    tallest: 24_000,
  },
  /** How much a hollow lies in its own shade, by how far it lies below the points round it, in steps. */
  hollow: 1.5,
};

export interface TileId {
  /** 0 to 5, and how often it was halved. */
  face: number;
  level: number;
  /** Which one along its two sides, 0 to 2^level - 1. */
  x: number;
  y: number;
}

export interface TileData extends TileId {
  /** From the planet's middle, m. All places are measured from there. */
  middle: [number, number, number];
  /** Of a ball round it that holds all of the piece, m, and its lowest and highest height. */
  reach: number;
  low: number;
  high: number;
  /** Places, m, and how far each has to move to lie on the parent's ground. */
  place: Float32Array;
  toParent: Float32Array;
  /** Straight up from the ground, and in the fourth number the share of the sun that comes past the mountains. */
  normal: Int8Array;
  parentNormal: Int8Array;
  /** Roots of the linear colour, and the share of the sky that the place sees. */
  tone: Uint8Array;
  parentTone: Uint8Array;
  /** How much of the place is under trees, here and on the parent, and two numbers without a meaning. */
  cover: Uint8Array;
}

/** The three axes of each side of the box: to the right, up, and out. */
const FACES: readonly (readonly number[])[] = [
  [0, 0, -1, 0, 1, 0, 1, 0, 0],
  [0, 0, 1, 0, 1, 0, -1, 0, 0],
  [1, 0, 0, 0, 0, -1, 0, 1, 0],
  [1, 0, 0, 0, 0, 1, 0, -1, 0],
  [1, 0, 0, 0, 1, 0, 0, 0, 1],
  [-1, 0, 0, 0, 1, 0, 0, 0, -1],
];

const QUARTER = Math.PI / 4;
export const pow2 = (n: number): number => (n < 31 ? 1 << n : 2 * pow2(n - 1));

/** The unit direction of a place on a side of the box, `u` and `v` from -1 to 1. */
export function directionOf(
  face: number,
  u: number,
  v: number,
  out: [number, number, number] | Float64Array,
): void {
  onFace(face, tan(u * QUARTER), tan(v * QUARTER), out, 0);
}

function onFace(face: number, a: number, b: number, out: number[] | Float64Array, at: number) {
  const f = FACES[face]!;
  const k = 1 / Math.sqrt(1 + a * a + b * b);
  for (let i = 0; i < 3; i++) out[at + i] = (f[i]! * a + f[i + 3]! * b + f[i + 6]!) * k;
}

/** The width of a step on pieces of this level, m. */
export const tileCell = (radius: number, level: number): number =>
  (radius * 2 * QUARTER) / TILE.steps / pow2(level);

/** Heights and directions of a grid of points with one more all round. */
class Sheet {
  readonly side: number;
  readonly dir: Float64Array;
  readonly height: Float64Array;
  readonly tone: Float32Array;
  readonly normal: Float32Array;
  readonly cover: Float32Array;
  readonly water: Float32Array;

  constructor(readonly steps: number) {
    this.side = steps + 3;
    const count = this.side * this.side;
    this.dir = new Float64Array(3 * count);
    this.height = new Float64Array(count);
    this.tone = new Float32Array(4 * count);
    this.normal = new Float32Array(3 * count);
    this.cover = new Float32Array(count);
    this.water = new Float32Array(count);
  }

  /** Index of a point: -1 to `steps` + 1 along both sides. */
  at(i: number, j: number): number {
    return (j + 1) * this.side + i + 1;
  }

  fill(ground: Ground, look: PaintSpec, id: TileId, cell: number, sun: readonly number[]): void {
    const { steps, side, dir, height, tone, normal } = this;
    const { radius } = ground.spec;
    const whole = steps * pow2(id.level);
    const along = (from: number, i: number) =>
      tan(((2 * (from * steps + i)) / whole - 1) * QUARTER);
    const a = Array.from({ length: side }, (_, i) => along(id.x, i - 1));
    const b = Array.from({ length: side }, (_, j) => along(id.y, j - 1));
    const color: [number, number, number] = [0, 0, 0];
    const lie = { height: 0, slope: 0, gully: 0, noon: 0, depth: 0, crack: 0 };
    for (let j = 0, n = 0; j < side; j++)
      for (let i = 0; i < side; i++, n++) {
        onFace(id.face, a[i]!, b[j]!, dir, 3 * n);
        const x = dir[3 * n]!;
        const y = dir[3 * n + 1]!;
        const z = dir[3 * n + 2]!;
        height[n] = ground.height(x, y, z, cell);
        if (i === 0 || j === 0 || i === side - 1 || j === side - 1) continue;
        lie.height = height[n]!;
        lie.slope = ground.slope;
        lie.gully = ground.gully;
        lie.noon = x * sun[0]! + y * sun[1]! + z * sun[2]!;
        lie.depth = ground.depth;
        lie.crack = ground.crack;
        const ice = paint(look, lie, x, y, z, radius, cell, color);
        // The shore is where this crosses a half, so a line between two points finds it.
        this.water[n] = Math.min(0.5 + (0.5 * lie.depth) / (cell * TILE.shore), 1 - ice);
        const { forest } = look;
        const cover = forest ? forestAt(forest, lie, x, y, z, radius, cell) : 0;
        this.cover[n] = cover;
        // Crowns are wider than the room of a tree, so few trees hide much ground.
        const hidden = 1 - (1 - cover) * (1 - cover);
        if (forest) for (let k = 0; k < 3; k++) color[k]! += (forest.roof[k]! - color[k]!) * hidden;
        tone.set(color, 4 * n);
      }
    // Straight up, square to the lines between the neighbours, and how deep a point lies among them.
    for (let j = 0; j <= steps; j++)
      for (let i = 0; i <= steps; i++) {
        const n = this.at(i, j);
        const [w, e, s, o] = [n - 1, n + 1, n - side, n + side];
        const d = [0, 0, 0];
        const t = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          d[k] = dir[3 * e + k]! * (radius + height[e]!) - dir[3 * w + k]! * (radius + height[w]!);
          t[k] = dir[3 * o + k]! * (radius + height[o]!) - dir[3 * s + k]! * (radius + height[s]!);
        }
        const nx = d[1]! * t[2]! - d[2]! * t[1]!;
        const ny = d[2]! * t[0]! - d[0]! * t[2]!;
        const nz = d[0]! * t[1]! - d[1]! * t[0]!;
        const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        normal[3 * n] = nx * l;
        normal[3 * n + 1] = ny * l;
        normal[3 * n + 2] = nz * l;
        const round = (height[w]! + height[e]! + height[s]! + height[o]!) / 4;
        tone[4 * n + 3] =
          1 - Math.max(-0.12, Math.min(0.5, ((round - height[n]!) / cell) * TILE.hollow));
      }
  }
}

const own = new Sheet(TILE.steps);
const parents = new Sheet(TILE.steps / 2);
const PLACES = TILE.sun.places + 1;
const horizon = new Float64Array(PLACES * PLACES);

/** For a few places of the piece: the slope to the top of whatever stands between them and the sun, far away. */
function findHorizon(ground: Ground, cell: number, sun: readonly number[]): void {
  const { places, from, grow, blur, tallest } = TILE.sun;
  const { radius } = ground.spec;
  const every = TILE.steps / places;
  for (let j = 0, n = 0; j < PLACES; j++)
    for (let i = 0; i < PLACES; i++, n++) {
      const k = own.at(i * every, j * every);
      const x = own.dir[3 * k]!;
      const y = own.dir[3 * k + 1]!;
      const z = own.dir[3 * k + 2]!;
      const rise = x * sun[0]! + y * sun[1]! + z * sun[2]!;
      const flat = Math.sqrt(Math.max(1e-9, 1 - rise * rise));
      const h = own.height[k]!;
      let best = -1;
      // By night there is nothing to hide.
      if (rise > -0.12) {
        const [ax, ay, az] = [
          (sun[0]! - x * rise) / flat,
          (sun[1]! - y * rise) / flat,
          (sun[2]! - z * rise) / flat,
        ];
        const level = Math.max(0.02, rise / flat);
        for (let d = from * cell; d * level < tallest && d < radius * 0.3; d *= grow) {
          const t = d / radius;
          const l = 1 / Math.sqrt(1 + t * t);
          const wide = Math.max(cell, d * blur);
          const top = ground.height((x + ax * t) * l, (y + ay * t) * l, (z + az * t) * l, wide);
          // The ball falls away from under a straight line.
          best = Math.max(best, (top - h - 0.5 * d * t) / d);
        }
      }
      horizon[n] = best;
    }
}

/** The share of the sun that a point of the piece gets past everything that stands in the way. */
function sunAt(i: number, j: number, cell: number, sun: readonly number[]): number {
  const { places, near, soft } = TILE.sun;
  const { steps } = TILE;
  const n = own.at(i, j);
  const { dir, height } = own;
  const x = dir[3 * n]!;
  const y = dir[3 * n + 1]!;
  const z = dir[3 * n + 2]!;
  const rise = x * sun[0]! + y * sun[1]! + z * sun[2]!;
  if (rise < -0.12) return 1;
  const flat = Math.sqrt(Math.max(1e-9, 1 - rise * rise));
  const every = steps / places;
  const u = Math.min(places - 1e-6, i / every);
  const v = Math.min(places - 1e-6, j / every);
  const [iu, iv] = [Math.floor(u), Math.floor(v)];
  const [fu, fv] = [u - iu, v - iv];
  const m = iv * PLACES + iu;
  let top =
    (horizon[m]! * (1 - fu) + horizon[m + 1]! * fu) * (1 - fv) +
    (horizon[m + PLACES]! * (1 - fu) + horizon[m + PLACES + 1]! * fu) * fv;
  // Along the grid, one step toward the sun.
  const e = own.at(i + 1, j);
  const o = own.at(i, j + 1);
  let du = 0;
  let dv = 0;
  for (let k = 0; k < 3; k++) {
    du += (dir[3 * e + k]! - dir[3 * n + k]!) * sun[k]!;
    dv += (dir[3 * o + k]! - dir[3 * n + k]!) * sun[k]!;
  }
  const size = Math.sqrt(du * du + dv * dv) || 1;
  du /= size;
  dv /= size;
  for (const d of near) {
    const a = i + du * d;
    const b = j + dv * d;
    if (a < -1 || b < -1 || a > steps + 0.999 || b > steps + 0.999) break;
    const [ia, ib] = [Math.floor(a), Math.floor(b)];
    const [fa, fb] = [a - ia, b - ib];
    const p = own.at(ia, ib);
    const q = p + own.side;
    const h =
      (height[p]! * (1 - fa) + height[p + 1]! * fa) * (1 - fb) +
      (height[q]! * (1 - fa) + height[q + 1]! * fa) * fb;
    top = Math.max(top, (h - height[n]!) / (d * cell));
  }
  const free = (rise / flat - top) / soft;
  return Math.max(0, Math.min(1, 0.5 + 0.5 * free));
}

const signed = (x: number) => Math.max(-127, Math.min(127, Math.round(x * 127)));
const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));

/** Builds one piece of a planet's ground. `sun` is the unit direction from the planet to its star. */
export function buildTile(
  ground: Ground,
  look: PaintSpec,
  id: TileId,
  sun: readonly number[],
): TileData {
  const { steps } = TILE;
  const { radius } = ground.spec;
  const cell = tileCell(radius, id.level);
  own.fill(ground, look, id, cell, sun);
  parents.fill(ground, look, id, 2 * cell, sun);
  findHorizon(ground, cell, sun);

  const side = steps + 1;
  const count = side * side + 4 * side;
  const out: TileData = {
    ...{ face: id.face, level: id.level, x: id.x, y: id.y },
    ...{ middle: [0, 0, 0], reach: 0, low: Infinity, high: -Infinity },
    place: new Float32Array(3 * count),
    toParent: new Float32Array(3 * count),
    normal: new Int8Array(4 * count),
    parentNormal: new Int8Array(4 * count),
    tone: new Uint8Array(4 * count),
    parentTone: new Uint8Array(4 * count),
    cover: new Uint8Array(4 * count),
  };
  const { middle, place } = out;
  const center = own.at(steps / 2, steps / 2);
  for (let k = 0; k < 3; k++) middle[k] = own.dir[3 * center + k]! * (radius + own.height[center]!);

  const up: number[] = [0, 0, 0];
  const color: number[] = [0, 0, 0, 0];
  for (let j = 0, n = 0; j < side; j++)
    for (let i = 0; i < side; i++, n++) {
      const m = own.at(i, j);
      const h = own.height[m]!;
      out.low = Math.min(out.low, h);
      out.high = Math.max(out.high, h);
      // The parent has a point here, or draws a line between two of its own. Its squares are cut the way of `cutsAcross`.
      const [pi, pj] = [i >> 1, j >> 1];
      const [oi, oj] = [i & 1, j & 1];
      const across = oi === 1 && oj === 1 && cutsAcross(pi, pj);
      const p = parents.at(across ? pi + 1 : pi, pj);
      const q = parents.at(across ? pi : pi + oi, pj + oj);
      const [hp, hq] = [radius + parents.height[p]!, radius + parents.height[q]!];
      let r2 = 0;
      for (let k = 0; k < 3; k++) {
        const at = own.dir[3 * m + k]! * (radius + h) - middle[k]!;
        place[3 * n + k] = at;
        r2 += at * at;
        out.toParent[3 * n + k] =
          0.5 * (parents.dir[3 * p + k]! * hp + parents.dir[3 * q + k]! * hq) - middle[k]! - at;
        up[k] = 0.5 * (parents.normal[3 * p + k]! + parents.normal[3 * q + k]!);
        out.normal[4 * n + k] = signed(own.normal[3 * m + k]!);
      }
      out.reach = Math.max(out.reach, r2);
      for (let k = 0; k < 4; k++) {
        color[k] = 0.5 * (parents.tone[4 * p + k]! + parents.tone[4 * q + k]!);
        const mine = own.tone[4 * m + k]!;
        out.tone[4 * n + k] = byte(k < 3 ? Math.sqrt(mine) : mine);
        out.parentTone[4 * n + k] = byte(k < 3 ? Math.sqrt(color[k]!) : color[k]!);
      }
      out.cover[4 * n] = byte(own.cover[m]!);
      out.cover[4 * n + 1] = byte(0.5 * (parents.cover[p]! + parents.cover[q]!));
      out.cover[4 * n + 2] = byte(own.water[m]!);
      out.cover[4 * n + 3] = byte(0.5 * (parents.water[p]! + parents.water[q]!));
      const l = 1 / Math.sqrt(up[0]! * up[0]! + up[1]! * up[1]! + up[2]! * up[2]!);
      for (let k = 0; k < 3; k++) out.parentNormal[4 * n + k] = signed(up[k]! * l);
      const light = signed(sunAt(i, j, cell, sun));
      out.normal[4 * n + 3] = light;
      out.parentNormal[4 * n + 3] = light;
    }
  hangSkirts(out, cell * TILE.skirt);
  out.reach = Math.sqrt(out.reach) + cell * TILE.skirt;
  return out;
}

/** The points of the rim, once more, a little lower. */
function hangSkirts(out: TileData, deep: number): void {
  const side = TILE.steps + 1;
  const { middle } = out;
  const l = Math.sqrt(middle[0] * middle[0] + middle[1] * middle[1] + middle[2] * middle[2]);
  for (let edge = 0, n = side * side; edge < 4; edge++)
    for (let i = 0; i < side; i++, n++) {
      const m = rim(edge, i);
      for (const list of [out.place, out.toParent]) list.copyWithin(3 * n, 3 * m, 3 * m + 3);
      for (const list of [out.normal, out.parentNormal, out.tone, out.parentTone, out.cover])
        list.copyWithin(4 * n, 4 * m, 4 * m + 4);
      for (let k = 0; k < 3; k++) out.place[3 * n + k]! -= (middle[k]! / l) * deep;
    }
}

/** The point `i` along one of the four edges, going round against the clock. */
function rim(edge: number, i: number): number {
  const side = TILE.steps + 1;
  const last = side - 1;
  if (edge === 0) return i;
  if (edge === 1) return i * side + last;
  if (edge === 2) return last * side + last - i;
  return (last - i) * side;
}

/** Which way a square is cut in two. By turns, so that no grain runs through the ground. */
const cutsAcross = (i: number, j: number): boolean => ((i + j) & 1) === 1;

/** The triangles of every piece: three points each, against the clock as seen from above. */
export function tileTriangles(): Uint16Array {
  const { steps } = TILE;
  const side = steps + 1;
  const list: number[] = [];
  for (let j = 0; j < steps; j++)
    for (let i = 0; i < steps; i++) {
      const a = j * side + i;
      const [b, c, d] = [a + 1, a + side, a + side + 1];
      if (cutsAcross(i, j)) list.push(a, b, c, b, d, c);
      else list.push(a, b, d, a, d, c);
    }
  for (let edge = 0; edge < 4; edge++)
    for (let i = 0; i < steps; i++) {
      const [a, b] = [rim(edge, i), rim(edge, i + 1)];
      const low = side * side + edge * side + i;
      list.push(a, low, b, b, low, low + 1);
    }
  return Uint16Array.from(list);
}
