import { type BufferGeometry, Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { KIND } from './look';
import { Skin } from './shell';

/**
 * What the enemy's ring is built of: angular slabs of armour with thin sharp edges, blocks of machinery, and vanes. All of them lie
 * on a surface, which is a function: two places on it, and how high above it.
 */
const TUNING = {
  /** How dark the foot of a plate is, where little light reaches. */
  foot: 0.16,
  /** Blocks: the space between two, and how dark they are at the bottom. */
  block: { gap: 0.12, foot: 0.2 },
} as const;
export type Place = (u: number, v: number, h: number) => Vector3;
export type Range = readonly [number, number];
export type Look = { lot: number; kind: number; tone: number };

export interface Slab {
  /** Where it bends or its outline has a corner, in order: a place along, and from where to where it is wide there. */
  rows: readonly (readonly [u: number, from: number, to: number])[];
  /** Places across at which the surface bends. */
  folds?: readonly number[];
  /** How high it stands where it begins and where it ends: so each laps over the next. */
  lift: Range;
  /** How far below the surface its sides reach, and how wide the slant at its edge is. */
  deep: number;
  bevel: number;
  look: Look;
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const far = (place: Place, a: Range, b: Range) => place(...a, 0).distanceTo(place(...b, 0));

/** Whether the way across and the way along turn so that "out" lies behind them. */
function isTurned(place: Place, u: number, v: number, du: number, dv: number): boolean {
  const mid = place(u, v, 0);
  const x = place(u + du, v, 0).sub(mid);
  const y = place(u, v + dv, 0).sub(mid);
  return x.cross(y).dot(place(u, v, 1).sub(mid)) < 0;
}

/** One slab of armour. Every face of it is flat. */
export function slab(to: Skin, place: Place, s: Slab): void {
  const { rows, folds = [], lift, deep, bevel, look } = s;
  const [first, last] = [rows[0]!, rows.at(-1)!];
  const [um, vm] = [(first[0] + last[0]) / 2, (first[1] + first[2]) / 2];
  const du = (last[0] - first[0]) * 0.02;
  const dv = (first[2] - first[1]) * 0.02;
  const [eu, ev] = [
    far(place, [um, vm], [um + du, vm]) / du,
    far(place, [um, vm], [um, vm + dv]) / dv,
  ];
  const [bu, bv] = [bevel / eu, bevel / ev];
  type Row = { u: number; from: number; to: number; down: number };
  const all: Row[] = rows.map(([u, from, to]) => ({ u, from, to, down: 0 }));
  /** The outline a little way in from an end. */
  const inner = (p: Row, q: Row): Row => {
    const k = Math.min(0.4, bu / Math.abs(q.u - p.u));
    return {
      ...{ u: mix(p.u, q.u, k), from: mix(p.from, q.from, k), to: mix(p.to, q.to, k) },
      down: 0,
    };
  };
  const [p, q] = [all[0]!, all.at(-1)!];
  const [i0, i1] = [inner(p, all[1]!), inner(q, all.at(-2)!)];
  const list: Row[] = [
    { ...p, down: 2 },
    { ...p, down: 1 },
    i0,
    ...all.slice(1, -1),
    i1,
    { ...q, down: 1 },
    { ...q, down: 2 },
  ];
  const across = (r: Row): [number, number][] => {
    const b = Math.min(bv, (r.to - r.from) * 0.4);
    const [lo, hi] = [r.from + b, r.to - b];
    return [
      [r.from, 2],
      [r.from, 1],
      [lo, 0],
      ...folds.map((f): [number, number] => [Math.min(hi, Math.max(lo, f)), 0]),
      [hi, 0],
      [r.to, 1],
      [r.to, 2],
    ];
  };
  const down: number[][] = [];
  const skin: [number, number][][] = [];
  const points = list.map((r) => {
    const top = mix(lift[0], lift[1], (r.u - p.u) / (q.u - p.u));
    const line = across(r);
    down.push(line.map(([, k]) => Math.max(k, r.down)));
    // The picture on it runs on down its sides.
    const under = top + deep;
    const x = (r.u - um) * eu + (r.down === 2 ? (r.u < um === du > 0 ? -under : under) : 0);
    skin.push(
      line.map(([v, k], j) => [
        x,
        (v - vm) * ev + (k === 2 ? (j ? under : -under) * Math.sign(dv) : 0),
      ]),
    );
    return line.map(([v, k]) => {
      const low = Math.max(k, r.down);
      return place(r.u, v, low === 2 ? -deep : low === 1 ? top - bevel : top);
    });
  });
  to.facets(
    points,
    (i, j) => skin[i]![j]!,
    { ...look, tone: (i, j) => look.tone * (down[i]![j] === 2 ? TUNING.foot : 1) },
    isTurned(place, um, vm, du, dv),
  );
}

/** A box on a surface, open below. `taper`: how much narrower it is on top. */
export function box(
  to: Skin,
  place: Place,
  [u0, u1]: Range,
  [v0, v1]: Range,
  [h0, h1]: Range,
  look: Look,
  taper = 0,
): void {
  const [um, vm] = [(u0 + u1) / 2, (v0 + v1) / 2];
  const [long, wide] = [far(place, [u0, vm], [u1, vm]), far(place, [um, v0], [um, v1])];
  const [tu, tv] = [((u1 - u0) * taper) / 2, ((v1 - v0) * taper) / 2];
  const us: Range[] = [
    [u0, 0],
    [u0 + tu, 1],
    [u1 - tu, 1],
    [u1, 0],
  ];
  const vs: Range[] = [
    [v0, 0],
    [v0 + tv, 1],
    [v1 - tv, 1],
    [v1, 0],
  ];
  const high = h1 - h0;
  to.facets(
    us.map(([u, a]) => vs.map(([v, b]) => place(u, v, a && b ? h1 : h0))),
    (i, j) => [[-high, 0, long, long + high][i]!, [-high, 0, wide, wide + high][j]!],
    { ...look, tone: (i, j) => look.tone * (us[i]![1] && vs[j]![1] ? 1 : TUNING.block.foot) },
    isTurned(place, um, vm, (u1 - u0) * 0.1, (v1 - v0) * 0.1),
  );
}

/** Fills a place with machinery: blocks cut from one another again and again, and smaller ones on them. */
export function blocks(
  to: Skin,
  place: Place,
  [u0, u1]: Range,
  [v0, v1]: Range,
  o: { least: number; high: Range; foot: number; rng: Rng; share?: number },
): void {
  const { least, high, foot, rng, share = 0.8 } = o;
  const [um, vm] = [(u0 + u1) / 2, (v0 + v1) / 2];
  const [long, wide] = [far(place, [u0, vm], [u1, vm]), far(place, [um, v0], [um, v1])];
  const goesLong = long > wide * rng.range(0.6, 1.7);
  const size = goesLong ? long : wide;
  if (size > least * 2 && (size > least * 5 || rng.float() < 0.75)) {
    const k = rng.range(0.26, 0.74);
    if (goesLong) {
      const m = mix(u0, u1, k);
      blocks(to, place, [u0, m], [v0, v1], o);
      blocks(to, place, [m, u1], [v0, v1], o);
    } else {
      const m = mix(v0, v1, k);
      blocks(to, place, [u0, u1], [v0, m], o);
      blocks(to, place, [u0, u1], [m, v1], o);
    }
    return;
  }
  if (rng.float() > share) return;
  const { gap } = TUNING.block;
  const [gu, gv] = [(gap / long) * (u1 - u0), (gap / wide) * (v1 - v0)];
  const h = mix(high[0], high[1], rng.float() ** 1.8);
  const look: Look = { lot: rng.float(), kind: KIND.works, tone: rng.range(0.6, 1.2) };
  box(
    to,
    place,
    [u0 + gu, u1 - gu],
    [v0 + gv, v1 - gv],
    [foot, h],
    look,
    rng.float() < 0.3 ? 0.3 : 0.02,
  );
  if (rng.float() < 0.45) {
    const [a, b] = [rng.range(0.08, 0.4), rng.range(0.08, 0.4)];
    const [c, d] = [rng.range(0.6, 0.92), rng.range(0.6, 0.92)];
    box(
      to,
      place,
      [mix(u0, u1, a), mix(u0, u1, c)],
      [mix(v0, v1, b), mix(v0, v1, d)],
      [h - 0.05, h + rng.range(0.2, 0.9)],
      { ...look, lot: rng.float(), kind: rng.float() < 0.3 ? KIND.titanium : KIND.works },
    );
  }
}

/** A thin blade between two places, that stands up from a surface: how thick it is, and how deep its foot. */
export function vane(
  to: Skin,
  place: Place,
  [a, b]: readonly [Range, Range],
  thick: number,
  [foot, h0, h1]: readonly [number, number, number],
  look: Look,
): void {
  // Along the blade, and across it, on the same surface.
  const on: Place = (t, w, h) => place(mix(a[0], b[0], t) + w, mix(a[1], b[1], t), h);
  const long = far(place, a, b);
  const w = thick / 2;
  const rows = [
    [0, h0 * 0.6 + foot * 0.4],
    [0.12, h0],
    [0.88, h1],
    [1, h1 * 0.6 + foot * 0.4],
  ] as const;
  const points = rows.map(([t, h]) => [
    on(t, -w, foot),
    on(t, -w * 0.4, h),
    on(t, w * 0.4, h),
    on(t, w, foot),
  ]);
  const high = Math.max(h0, h1) - foot;
  to.facets(
    points,
    (i, j) => [rows[i]![0] * long, [0, high, high + 0.1, high * 2][j]!],
    { ...look, tone: (_, j) => look.tone * (j === 1 || j === 2 ? 1 : TUNING.foot) },
    isTurned(on, 0.5, 0, 0.1, w),
  );
}

/** A weapon: a low splinter of armour, not alike on any two sides, with a slit it looks out of. It turns about y and looks along x. */
export function gun(): BufferGeometry {
  const to = new Skin();
  const way = (x: number, z: number, y: number) => new Vector3(x, y, z);
  // The outline at its foot, at its shoulder, and on its back: x, z.
  const foot = [
    [1.5, -0.42],
    [1.5, 0.36],
    [0.5, 1.02],
    [-0.75, 0.9],
    [-1.35, 0.2],
    [-1.05, -0.78],
    [0.35, -1.05],
  ] as const;
  const lay = (k: number, dx: number, y: number) =>
    [...foot, foot[0]].map(([x, z]) => way(x * k + dx, z * k, y));
  const rings = [
    lay(1, 0, -0.1),
    lay(1.02, 0, 0.3),
    lay(0.74, -0.16, 0.98),
    lay(0.3, -0.42, 1.3),
    lay(0.02, -0.5, 1.32),
  ];
  const place = (i: number, j: number) => rings[i]![j]!;
  const face = (kind: number, tone: number, i0: number, j0: number, j1: number) =>
    to.facets(
      [i0, i0 + 1].map((i) =>
        Array.from({ length: j1 - j0 + 1 }, (_, n) => place(i, j0 + n).clone()),
      ),
      (i, j) => [j * 0.9, i * 0.7],
      { lot: 0.31 + 0.07 * i0, kind, tone: () => tone },
      false,
    );
  for (let i = 0; i < 4; i++) face(i % 2 ? KIND.ceramic : KIND.coat, i % 2 ? 1.25 : 0.8, i, 0, 7);
  // The slit: dark lips, and what glows between them.
  const lip: Place = (u, v, h) => new Vector3(1.0 + h - u * 0.45, 0.55 + u * 0.5, v);
  box(to, lip, [-0.5, 0.35], [-0.34, 0.28], [-0.4, 0.34], {
    lot: 0.8,
    kind: KIND.graphite,
    tone: 1,
  });
  box(to, lip, [-0.1, 0.0], [-0.26, 0.2], [0, 0.37], { lot: 0.1, kind: KIND.fire, tone: 1 });
  // Two ribs along its back, one longer than the other.
  const back: Place = (u, v, h) => new Vector3(u - 0.25, 1.06 + h, v);
  box(to, back, [-0.95, 0.35], [0.12, 0.22], [-0.3, 0.2], {
    lot: 0.6,
    kind: KIND.titanium,
    tone: 0.8,
  });
  box(to, back, [-0.6, 0.1], [-0.3, -0.2], [-0.3, 0.17], {
    lot: 0.4,
    kind: KIND.titanium,
    tone: 0.8,
  });
  return to.done();
}
