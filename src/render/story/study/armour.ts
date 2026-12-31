import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';

/**
 * Hard-edged hulls: flat faces through angular sections, and thick armour laid over them. Each armour slab is its own
 * solid with cut edges, so that every edge catches the light. Both halves of a ship are the same.
 */

/** The right half of a section: the deck, the shoulder, the flank and the keel, from the top down. */
export interface Rib {
  z: number;
  /** Half width of the flat top, and its height. */
  top: number;
  t: number;
  /** Half width at the flank, and where the flank starts and ends. */
  w: number;
  hi: number;
  lo: number;
  /** Half width of the flat keel, and its height. */
  keel: number;
  b: number;
}
export const rib = (
  z: number,
  [top, t]: [number, number],
  [w, hi, lo]: [number, number, number],
  [keel, b]: [number, number],
): Rib => ({ z, top, t, w, hi, lo, keel, b });

/** The strips of a half hull, by name. */
export const DECK = 0;
export const SHOULDER = 1;
export const FLANK = 2;
export const BILGE = 3;
export const KEEL = 4;
const half = (r: Rib): Vector3[] =>
  (
    [
      [0, r.t],
      [r.top, r.t],
      [r.w, r.hi],
      [r.w, r.lo],
      [r.keel, r.b],
      [0, r.b],
    ] as const
  ).map(([x, y]) => new Vector3(x, y, r.z));

/** How bright a face is painted, or its own colour. */
export type Tone = number | readonly [number, number, number];

/** Collects flat faces, each with its own tone, and gives them to both sides of the ship. */
export class Faces {
  private readonly p: number[] = [];
  private readonly c: number[] = [];
  /** As given, and again on the other side; as given only; or only on the other side. */
  constructor(readonly mirrored: boolean | 'left' = true) {}
  tri(a: Vector3, b: Vector3, c: Vector3, tone: Tone = 1): void {
    const { mirrored } = this;
    if (mirrored !== 'left') for (const v of [a, b, c]) this.p.push(v.x, v.y, v.z);
    if (mirrored) for (const v of [a, c, b]) this.p.push(-v.x, v.y, v.z);
    for (let i = 0; i < (mirrored === true ? 18 : 9); i++)
      this.c.push(typeof tone === 'number' ? tone : tone[i % 3]!);
  }
  /** A flat polygon that faces along `way`. */
  fan(q: readonly Vector3[], way: Vector3, tone: Tone = 1): void {
    const n = new Vector3();
    for (let i = 1; i + 1 < q.length; i++)
      n.add(
        q[i]!.clone()
          .sub(q[0]!)
          .cross(q[i + 1]!.clone().sub(q[0]!)),
      );
    const out = n.dot(way) >= 0;
    for (let i = 1; i + 1 < q.length; i++)
      if (out) this.tri(q[0]!, q[i]!, q[i + 1]!, tone);
      else this.tri(q[0]!, q[i + 1]!, q[i]!, tone);
  }
  /** A slab on a flat convex outline, `thick` along `way`, its upper edges cut by `bevel`. */
  slab(q: readonly Vector3[], way: Vector3, thick: number, bevel: number, tone: Tone = 1): void {
    const n = way.clone().normalize();
    const mid = q.reduce((s, v) => s.add(v), new Vector3()).divideScalar(q.length);
    const m = q.length;
    const inward = q.map((v, i) => {
      const e = q[(i + 1) % m]!.clone().sub(v);
      const w = n.clone().cross(e).normalize();
      return w.dot(mid.clone().sub(v)) < 0 ? w.negate() : w;
    });
    const shoulder = q.map((v) => v.clone().addScaledVector(n, thick - bevel));
    const lid = q.map((v, i) => {
      const [a, b] = [inward[(i + m - 1) % m]!, inward[i]!];
      return v
        .clone()
        .addScaledVector(n, thick)
        .addScaledVector(a.clone().add(b), bevel / Math.max(0.3, 1 + a.dot(b)));
    });
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const out = inward[i]!.clone().negate();
      this.fan([q[i]!, q[j]!, shoulder[j]!, shoulder[i]!], out, tone);
      this.fan([shoulder[i]!, shoulder[j]!, lid[j]!, lid[i]!], out.add(n), tone);
    }
    this.fan(lid, n, tone);
  }
  get size(): number {
    return this.p.length / 9;
  }
  done(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** The bare hull through its ribs, closed at both ends. */
export function hull(ribs: readonly Rib[], to = new Faces()): Faces {
  for (let j = 0; j + 1 < ribs.length; j++) {
    const [a, b] = [half(ribs[j]!), half(ribs[j + 1]!)];
    for (let k = 0; k < 5; k++) to.fan([a[k]!, a[k + 1]!, b[k + 1]!, b[k]!], facing(a, b, k));
  }
  to.fan(half(ribs[0]!), new Vector3(0, 0, -1));
  to.fan(half(ribs.at(-1)!), new Vector3(0, 0, 1));
  return to;
}
function facing(a: Vector3[], b: Vector3[], k: number): Vector3 {
  const n = b[k + 1]!.clone()
    .sub(a[k]!)
    .cross(b[k]!.clone().sub(a[k + 1]!));
  const mid = a[k]!.clone()
    .add(b[k + 1]!)
    .multiplyScalar(0.5);
  const core = new Vector3(0, (a[0]!.y + a[5]!.y) / 2, mid.z);
  return n.dot(mid.sub(core)) < 0 ? n.negate().normalize() : n.normalize();
}

export interface Cover {
  /** Which ribs it runs between, and which strips it covers. */
  from: number;
  to: number;
  strips: readonly number[];
  /** About how long one slab is, and how wide the gap between two. */
  long: number;
  gap: number;
  thick: readonly [number, number];
  bevel: number;
  /** The share of places left open, where the machinery below shows. */
  open?: number;
  /** Strips where nothing is left open in the first layer. */
  closed?: readonly number[];
  /** How far a cut between two slabs leans, in the hull's units. */
  lean?: number;
  /** How high above the hull it lies: a second layer lies on the first. */
  lift?: number;
  /** Paint by place, over the tones that chance gives. */
  paint?: (at: Vector3) => Tone | undefined;
  /** The share of slabs in the second colour, and that colour. */
  accent?: readonly [number, number, number, number];
  /** The share of slabs that are split along the hull. */
  split?: number;
}
/** Armour over a hull: long slabs with leaning cuts between them, some with a corner taken off. */
export function armour(ribs: readonly Rib[], c: Cover, rng: Rng, to: Faces): void {
  for (let j = c.from; j < c.to; j++) {
    const [a, b] = [half(ribs[j]!), half(ribs[j + 1]!)];
    for (const k of c.strips) {
      const n = facing(a, b, k);
      const [p, q, r, s] = [a[k]!, a[k + 1]!, b[k]!, b[k + 1]!];
      const run = (p.distanceTo(r) + q.distanceTo(s)) / 2;
      const wide = (p.distanceTo(q) + r.distanceTo(s)) / 2;
      if (wide < c.gap * 4) continue;
      const at = (u: number, v: number) =>
        p
          .clone()
          .lerp(r, u)
          .lerp(q.clone().lerp(s, u), v)
          .addScaledVector(n, (c.lift ?? 0) - 0.01);
      const many = Math.max(1, Math.round(run / c.long));
      // Where the cuts are, and how they lean. The ends stand upright, so that the next stretch joins.
      const cuts = Array.from({ length: many + 1 }, (_, i) => {
        const inner = i > 0 && i < many;
        const lean = inner ? (((c.lean ?? 0.4) * (rng.float() < 0.75 ? 1 : -1)) / run) * 1 : 0;
        return { u: i / many + (inner ? rng.range(-0.16, 0.16) / many : 0), lean };
      });
      const gu = c.gap / run / 2;
      const gv = c.gap / wide / 2;
      for (let i = 0; i < many; i++) {
        const [l, m] = [cuts[i]!, cuts[i + 1]!];
        const splits = rng.float() < (c.split ?? 0.4) && wide > c.gap * 12;
        const mid = rng.range(0.34, 0.66);
        for (const [v0, v1] of splits
          ? [[0, mid] as const, [mid, 1] as const]
          : [[0, 1] as const]) {
          const roll = rng.float();
          const high = rng.range(...c.thick);
          const plain = roll > 0.9 ? 0.42 : rng.range(0.8, 1.05);
          const [share, ...second] = c.accent ?? [0, 1, 1, 1];
          const tone: Tone = roll < share ? second : plain;
          const cutOff = rng.float();
          const gapHere = rng.float() < (c.open ?? 0);
          if (gapHere && (c.lift || !c.closed?.includes(k))) continue;
          const [x0, x1] = [v0 + gv, v1 - gv];
          const left = (v: number) => l.u + gu + l.lean * (v - 0.5) * 2;
          const right = (v: number) => m.u - gu + m.lean * (v - 0.5) * 2;
          const spot: [number, number][] = [
            [left(x0), x0],
            [right(x0), x0],
            [right(x1), x1],
            [left(x1), x1],
          ];
          // One corner is taken off.
          if (cutOff < 0.45) {
            const bite = Math.min(0.42, (0.35 * wide) / run / (right(x1) - left(x1)));
            const deep = 0.38 * (x1 - x0);
            const u1 = right(x1);
            const u0 = left(x1);
            if (cutOff < 0.24)
              spot.splice(2, 1, [right(x1 - deep), x1 - deep], [u1 - bite * (u1 - u0), x1]);
            else spot.splice(3, 1, [u0 + bite * (u1 - u0), x1], [left(x1 - deep), x1 - deep]);
          }
          const line = spot.map(([u, v]) => at(u, v));
          const middle = line.reduce((s0, v) => s0.add(v), new Vector3()).divideScalar(line.length);
          if (to.mirrored === 'left') middle.x *= -1;
          to.slab(line, n, high, Math.min(c.bevel, high * 0.8), c.paint?.(middle) ?? tone);
        }
      }
    }
  }
}

/** A flat blade from an outline (x and z), `thick` high round y = 0, its edges cut on both faces. */
export function blade(
  line: readonly [number, number][],
  thick: number,
  bevel: number,
  to: Faces,
): void {
  const q = line.map(([x, z]) => new Vector3(x, 0, z));
  to.slab(q, new Vector3(0, 1, 0), thick / 2, bevel);
  to.slab(q, new Vector3(0, -1, 0), thick / 2, bevel);
}

/** Calls back with each stretch of a strip: a point on it from two shares, its face, its length and its width. */
function along(
  ribs: readonly Rib[],
  [from, to]: readonly [number, number],
  strip: number,
  go: (at: (u: number, v: number) => Vector3, n: Vector3, run: number, wide: number) => void,
): void {
  for (let j = from; j < to; j++) {
    const [a, b] = [half(ribs[j]!), half(ribs[j + 1]!)];
    const [p, q, r, s] = [a[strip]!, a[strip + 1]!, b[strip]!, b[strip + 1]!];
    const at = (u: number, v: number) => p.clone().lerp(r, u).lerp(q.clone().lerp(s, u), v);
    go(
      at,
      facing(a, b, strip),
      (p.distanceTo(r) + q.distanceTo(s)) / 2,
      (p.distanceTo(q) + r.distanceTo(s)) / 2,
    );
  }
}

/** Open decks along a strip: shelves over one another, with posts between them. */
export function gallery(
  ribs: readonly Rib[],
  span: readonly [number, number],
  strip: number,
  decks: number,
  deep: number,
  to: Faces,
): void {
  along(ribs, span, strip, (at, n, run) => {
    const down = at(0.5, 1).sub(at(0.5, 0)).normalize();
    const shelf = (
      u0: number,
      v0: number,
      u1: number,
      v1: number,
      way: Vector3,
      k: number,
      out: number,
    ) => {
      const [a, b] = [at(u0, v0), at(u1, v1)];
      to.slab(
        [a, b, b.clone().addScaledVector(n, out), a.clone().addScaledVector(n, out)],
        way,
        k,
        k * 0.3,
        0.8,
      );
    };
    for (let i = 0; i <= decks; i++) shelf(0.01, i / decks, 0.99, i / decks, down, 0.05, deep);
    const posts = Math.max(2, Math.round(run / 0.8));
    for (let i = 0; i <= posts; i++)
      shelf(
        0.01 + (0.95 * i) / posts,
        0,
        0.01 + (0.95 * i) / posts,
        1,
        new Vector3(0, 0, 1),
        0.07,
        deep * 0.8,
      );
  });
}

/** Places for lit windows on a strip, in rows, gathered in clusters. */
export function windows(
  ribs: readonly Rib[],
  span: readonly [number, number],
  strip: number,
  rows: number,
  share: number,
  lift: number,
  rng: Rng,
): { at: Vector3; way: Vector3 }[] {
  const out: { at: Vector3; way: Vector3 }[] = [];
  along(ribs, span, strip, (at, n, run) => {
    const groups = Math.max(1, Math.round(run / 0.8));
    for (let g = 0; g < groups; g++)
      for (let r = 0; r < rows; r++) {
        if (rng.float() > share) continue;
        const many = rng.int(2, 5);
        for (let i = 0; i < many; i++) {
          const u = (g + 0.16 + (i * 0.13 * 0.8) / 0.8) / groups;
          out.push({ at: at(u, (r + 0.5) / rows).addScaledVector(n, lift), way: n });
        }
      }
  });
  return out;
}

/** Small houses stand in rows, at places so far apart (in their own size), along the hull and across it. */
const ROWS = { along: 2.3, across: 1.25 } as const;
/** Machinery and small houses set on a strip in clusters: boxes, some with another on top, and long pipes. */
export function crust(
  ribs: readonly Rib[],
  span: readonly [number, number],
  strip: number,
  { many, size, lift }: { many: number; size: number; lift: number },
  rng: Rng,
  to: Faces,
): void {
  along(ribs, span, strip, (at, n, run, wide) => {
    const clusters = Math.max(1, Math.round(run / 2.4));
    const middles = Array.from({ length: clusters }, () => [rng.float(), rng.float()] as const);
    const taken = new Set<string>();
    for (let i = 0; i < many * run; i++) {
      const [mu, mv] = middles[rng.int(0, clusters - 1)]!;
      const pipe = rng.float() < 0.28;
      const [l, w] = pipe
        ? [size * rng.range(2.5, 7), size * 0.16]
        : [size * rng.range(0.5, 2.2), size * rng.range(0.35, 1.1)];
      const h = pipe ? size * 0.22 : size * rng.range(0.25, 1.1);
      let u = mu + (rng.normal() * 0.7) / run;
      let s = mv + (rng.normal() * 0.42) / wide;
      let isFree = true;
      let place = '';
      if (!pipe) {
        // One place holds one house: scattered over the plates they would look like dice.
        const [du, dv] = [(size * ROWS.along) / run, (size * ROWS.across) / wide];
        const [row, col] = [Math.round((u - mu) / du), Math.round((s - mv) / dv)];
        [u, s] = [mu + row * du, mv + col * dv];
        place = `${mu} ${row} ${col}`;
        isFree = !taken.has(place);
      }
      const box = (k: number, up: number, high: number) => {
        const [du, dv] = [(l * k) / run / 2, (w * k) / wide / 2];
        if (u - du < 0.01 || u + du > 0.99 || s - dv < 0.03 || s + dv > 0.97) return false;
        const q = (
          [
            [u - du, s - dv],
            [u + du, s - dv],
            [u + du, s + dv],
            [u - du, s + dv],
          ] as const
        ).map(([a, b]) => at(a, b).addScaledVector(n, up));
        const tone = rng.float() < 0.3 ? 0.35 : rng.range(0.7, 1.1);
        if (isFree) to.slab(q, n, high, Math.min(high, w * k) * 0.22, tone);
        return true;
      };
      // Nothing stands on a house that found no room.
      const stands = box(1, lift, h);
      if (stands && place) taken.add(place);
      if (stands && !pipe && rng.float() < 0.4)
        box(rng.range(0.4, 0.7), lift + h, h * rng.range(0.4, 1.1));
    }
  });
}

/** A square bar from one place to another. */
export function strut(a: Vector3, b: Vector3, r: number, to: Faces, tone: Tone = 1): void {
  const way = b.clone().sub(a).normalize();
  const x = new Vector3(0.3, 1, 0.2).cross(way).normalize().multiplyScalar(r);
  const y = way.clone().cross(x);
  const ends = [a, b].map((p) =>
    [x, y, x.clone().negate(), y.clone().negate()].map((o) => p.clone().add(o)),
  ) as [Vector3[], Vector3[]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const out = ends[0][i]!.clone().add(ends[0][j]!).multiplyScalar(0.5).sub(a);
    to.fan([ends[0][i]!, ends[0][j]!, ends[1][j]!, ends[1][i]!], out, tone);
  }
}
