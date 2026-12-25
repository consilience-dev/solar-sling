import { derive, makeRng } from '@/core/prng';

/**
 * Where the rocks of a field are. The field has no end: each size of rock stands in a box round the eye, and what
 * leaves it on one side comes in on the other. A rock comes in as small as nothing and grows over the last part of the
 * way, while it is about a pixel wide, so that none appears.
 */

export interface Kind {
  /** Radius, m, from and to. */
  size: readonly [number, number];
  many: number;
  /** Half the box, m: along the belt, and up and down. */
  reach: number;
  high: number;
  /** Which shapes it may have: the first, and how many. */
  shapes: readonly [number, number];
  /** Pieces that keep a rock of this kind company, and how small they are for its size. */
  company?: Company;
}
export interface Strewn {
  /** Where each lies: from the middle of its rock, for a rock of size 1. */
  at: readonly (readonly [number, number, number])[];
  /** Their size, m, and how much of that is under the ground. */
  size: readonly [number, number];
  sunk: number;
  shapes: readonly [number, number];
}
export interface Company {
  many: number;
  size: readonly [number, number];
  shapes: readonly [number, number];
}

export interface FieldSpec {
  seed: number;
  kinds: readonly Kind[];
  /** The belt lies level at this height, m. */
  level?: number;
  /** A round way through the belt, level with it, which every rock keeps clear of by its own size and `wide` metres more. */
  way?: { middle: readonly [x: number, z: number]; radius: number; wide: number };
  /** Rocks that stand in a place of their own. */
  placed?: readonly {
    at: readonly [number, number, number];
    size: number;
    shape: number;
    isStill?: boolean;
  }[];
  /** Boulders that lie on the first placed rock and turn with it. */
  strewn?: Strewn;
  /** What keeps the placed ones company. */
  company?: Company;
}

/** Numbers for each rock as the shader reads them: place and size; turn; shape, a number of its own, brightness, and 1 if marks can be on it. */
export const PER_ROCK = 12;

/** Rocks that somebody puts in their places. */
export interface Rows {
  readonly count: number;
  /** PER_ROCK numbers for each rock. A size of 0 is a rock that is not there now. Which shape each has never changes. */
  readonly data: Float32Array;
  /** Puts every rock where it is at a time, as seen from a place. */
  update(ex: number, ey: number, ez: number, time: number): void;
}

const TUNING = {
  /** The last part of the box, in which a rock grows from nothing. */
  edge: 0.3,
  /** Turning, rad/s, for a rock of 1 m, and how it falls off with size. */
  spin: { base: 0.42, power: 0.55, most: 1.1, spread: [0.35, 1.3] },
  /** Company: how far out it is, in sizes of its rock, and how fast it goes round, rad/s. */
  company: { from: 1.75, to: 4.2, flat: 0.5, round: 0.02, sees: 1100 },
  bright: [0.78, 1.12],
  /** Rocks of at least this size are not put inside each other, if that is found in so many tries. */
  /** Boulders are seen from this many times their size, m. */
  lying: { sees: 900 },
  apart: { size: 3, tries: 40 },
  /** A stretched rock reaches this many sizes from its middle. */
  girth: 1.6,
} as const;

interface Rock {
  x: number;
  y: number;
  z: number;
  size: number;
  /** Half the box; 0 for one that stays in its place. */
  reach: number;
  high: number;
  axis: readonly [number, number, number];
  speed: number;
  turn: number;
  /** The rock it keeps company with, or -1. */
  of: number;
  /** It lies on that rock. */
  isLying?: boolean;
}

export class Field implements Rows {
  readonly count: number;
  readonly data: Float32Array;
  private readonly rocks: Rock[] = [];

  constructor(private readonly spec: FieldSpec) {
    const level = spec.level ?? 0;
    const rng = makeRng(derive(spec.seed, 'rocks'));
    const more: number[] = [];
    const { spin, bright, company } = TUNING;
    const way = (): [number, number, number] => {
      const v = [rng.normal(), rng.normal(), rng.normal()] as const;
      const k = 1 / Math.hypot(...v);
      return [v[0] * k, v[1] * k, v[2] * k];
    };
    const add = (
      rock: Pick<Rock, 'x' | 'y' | 'z' | 'size' | 'reach' | 'high' | 'of' | 'isLying'>,
      shape: number,
    ) => {
      this.rocks.push({
        ...rock,
        axis: way(),
        speed: Math.min(spin.most, spin.base / rock.size ** spin.power) * rng.range(...spin.spread),
        turn: rng.range(0, Math.PI * 2),
      });
      more.push(shape, rng.float(), rng.range(...bright));
    };
    const pick = ([first, many]: readonly [number, number]) => first + rng.int(0, many - 1);
    const sizeIn = ([a, b]: readonly [number, number]) => {
      // Many small ones for each large one.
      const k = rng.float();
      return 1 / Math.sqrt((1 - k) / (a * a) + k / (b * b));
    };
    const withCompany = (own: Company, size: number) => {
      const of = this.rocks.length - 1;
      for (let i = 0; i < own.many; i++) {
        const [x, y, z] = way();
        const out = size * (company.from + (company.to - company.from) * rng.float() ** 2);
        const place = { x: x * out, y: y * out * company.flat, z: z * out };
        add({ ...place, size: size * sizeIn(own.size), reach: 0, high: 0, of }, pick(own.shapes));
      }
    };
    for (const { at, size, shape, isStill } of spec.placed ?? []) {
      add({ x: at[0], y: at[1], z: at[2], size, reach: 0, high: 0, of: -1 }, shape);
      if (isStill) Object.assign(this.rocks.at(-1)!, { speed: 0, turn: 0 });
      if (spec.company) withCompany(spec.company, size);
    }
    for (const at of spec.strewn?.at ?? []) {
      const { shapes, sunk } = spec.strewn!;
      const size = sizeIn(spec.strewn!.size);
      const k = 1 - (sunk * size) / (this.rocks[0]!.size * Math.hypot(...at));
      const place = { x: at[0] * k, y: at[1] * k, z: at[2] * k };
      add({ ...place, size, reach: 0, high: 0, of: 0, isLying: true }, pick(shapes));
    }
    for (const kind of spec.kinds) {
      for (let i = 0; i < kind.many; i++) {
        const { reach, high } = kind;
        const size = sizeIn(kind.size);
        let [x, y, z, tries] = [0, 0, 0, 0];
        do {
          x = rng.range(-reach, reach);
          y = level + rng.range(-high, high);
          z = rng.range(-reach, reach);
        } while (this.isTaken(x, y, z, size, reach) && ++tries < TUNING.apart.tries);
        add({ x, y, z, size, reach, high, of: -1 }, pick(kind.shapes));
        if (kind.company) withCompany(kind.company, size);
      }
    }
    this.count = this.rocks.length;
    this.data = new Float32Array(this.count * PER_ROCK);
    for (let i = 0; i < this.count; i++)
      this.data.set(more.slice(i * 3, i * 3 + 3), i * PER_ROCK + 8);
  }

  /** A boulder goes where the rock under it goes. */
  private lay(r: Rock, o: number, ex: number, ey: number, ez: number): void {
    const { data } = this;
    const p = r.of * PER_ROCK;
    const [size, qx, qy, qz, qw] = [
      data[p + 3]!,
      data[p + 4]!,
      data[p + 5]!,
      data[p + 6]!,
      data[p + 7]!,
    ];
    // The place turned by the rock's turn.
    const tx = 2 * (qy * r.z - qz * r.y);
    const ty = 2 * (qz * r.x - qx * r.z);
    const tz = 2 * (qx * r.y - qy * r.x);
    const x = data[p]! + size * (r.x + qw * tx + qy * tz - qz * ty);
    const y = data[p + 1]! + size * (r.y + qw * ty + qz * tx - qx * tz);
    const z = data[p + 2]! + size * (r.z + qw * tz + qx * ty - qy * tx);
    const off = Math.hypot(x - ex, y - ey, z - ez);
    data[o] = x;
    data[o + 1] = y;
    data[o + 2] = z;
    data[o + 3] = r.size * grown(1 - off / (TUNING.lying.sees * r.size), TUNING.edge);
    // Its own turn, which stays, and then the rock's.
    const s = Math.sin(r.turn / 2);
    const [ax, ay, az, aw] = [r.axis[0] * s, r.axis[1] * s, r.axis[2] * s, Math.cos(r.turn / 2)];
    data[o + 4] = qw * ax + qx * aw + qy * az - qz * ay;
    data[o + 5] = qw * ay - qx * az + qy * aw + qz * ax;
    data[o + 6] = qw * az + qx * ay - qy * ax + qz * aw;
    data[o + 7] = qw * aw - qx * ax - qy * ay - qz * az;
  }

  /** Boxes should be whole times as wide as each other: then what is apart here stays so wherever the eye goes. */
  private isTaken(x: number, y: number, z: number, size: number, reach: number): boolean {
    const { apart, girth } = TUNING;
    if (size < apart.size) return false;
    return this.rocks.some((r) => {
      if (r.size < apart.size || r.of >= 0) return false;
      const box = r.reach > 0 ? Math.min(r.reach, reach) : reach;
      const near = Math.hypot(wrap(x - r.x, box), y - r.y, wrap(z - r.z, box));
      return near < (size + r.size) * girth;
    });
  }

  update(ex: number, ey: number, ez: number, time: number): void {
    const { data, rocks } = this;
    const { edge, company, girth } = TUNING;
    const { way, level = 0 } = this.spec;
    for (let i = 0, o = 0; i < rocks.length; i++, o += PER_ROCK) {
      const r = rocks[i]!;
      let { x, y, z, size } = r;
      if (r.isLying) {
        this.lay(r, o, ex, ey, ez);
        continue;
      }
      if (r.of >= 0) {
        const p = r.of * PER_ROCK;
        const whole = data[p + 3]! / rocks[r.of]!.size;
        size *= whole;
        const a = company.round * time;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        [x, z] = [data[p]! + x * c + z * s, data[p + 2]! + z * c - x * s];
        y += data[p + 1]!;
        const off = Math.hypot(x - ex, y - ey, z - ez);
        size *= grown(1 - off / (company.sees * r.size), edge);
      } else if (r.reach > 0) {
        const { reach, high } = r;
        const [dx, dz] = [wrap(x - ex, reach), wrap(z - ez, reach)];
        x = ex + dx;
        z = ez + dz;
        const k = Math.hypot(dx, dz) / reach;
        size *= grown(1 - k, edge) * grown(1 - Math.abs(y - level) / high, 0.1);
      }
      if (way) {
        const [ox, oz] = [x - way.middle[0], z - way.middle[1]];
        const out = Math.max(1, Math.hypot(ox, oz));
        const k = (out - way.radius) / out;
        const [sx, sy, sz] = [ox * k, y - level, oz * k];
        const off = Math.max(1e-6, Math.hypot(sx, sy, sz));
        const more = Math.hypot(off, r.size * girth + way.wide) / off - 1;
        x += sx * more;
        y += sy * more;
        z += sz * more;
      }
      data[o] = x;
      data[o + 1] = y;
      data[o + 2] = z;
      data[o + 3] = size;
      const half = 0.5 * (r.turn + r.speed * time);
      const s = Math.sin(half);
      data[o + 4] = r.axis[0] * s;
      data[o + 5] = r.axis[1] * s;
      data[o + 6] = r.axis[2] * s;
      data[o + 7] = Math.cos(half);
    }
  }
}

/** 0 at the edge of the box, and 1 from `edge` inward. */
function grown(inside: number, edge: number): number {
  const t = Math.min(1, Math.max(0, inside / edge));
  return t * t * (3 - 2 * t);
}

/** The same place in the box from -half to half. */
function wrap(d: number, half: number): number {
  const wide = 2 * half;
  return d - wide * Math.floor((d + half) / wide);
}
