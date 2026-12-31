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
  /** The edge of a plate: a wide shallow slope, a sharp one, and under it a groove that parts it from what carries it. */
  edge: { wide: 7, falls: 1.6, thick: 0.9, groove: 0.45 },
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
  const { wide, falls, thick, groove } = TUNING.edge;
  /** From its foot over its edge to its top: how far in, how high against its top (null: at its foot), how dark. */
  const total = Math.min(...lift) + deep;
  const isFine = total > thick * 1.6 && bevel > 0;
  const edge: readonly (readonly [number, number | null, number])[] = isFine
    ? [
        [groove, null, TUNING.foot],
        [groove, -thick, TUNING.foot * 1.4],
        [0, -thick, 0.4],
        [0, -bevel * (1 + falls), 1],
        [bevel, -bevel * falls, 1],
        [bevel * wide, 0, 1],
      ]
    : [
        [0, null, TUNING.foot],
        [0, -bevel, 1],
        [bevel, 0, 1],
      ];
  const many = edge.length;
  type Row = { u: number; from: number; to: number; e: number };
  const at = (u: number): [number, number] => {
    // Its outline at any place along.
    let i = 0;
    while (i < rows.length - 2 && u > rows[i + 1]![0]) i++;
    const [p, q] = [rows[i]!, rows[i + 1]!];
    const k = (u - p[0]) / (q[0] - p[0]);
    return [mix(p[1], q[1], k), mix(p[2], q[2], k)];
  };
  const span = last[0] - first[0];
  const row = (u: number, e: number): Row => {
    const [from, to1] = at(u);
    return { u, from, to: to1, e };
  };
  const inward = (d: number) => Math.min((d * bu) / Math.max(bevel, 1e-6), span * 0.24);
  const [head, tail] = [
    edge.map(([d], e) => row(first[0] + inward(d), e)),
    edge.map(([d], e) => row(last[0] - inward(d), e)),
  ];
  const [k0, k1] = [head.at(-1)!.u, tail.at(-1)!.u];
  const list: Row[] = [
    ...head,
    ...rows
      .slice(1, -1)
      .filter(([u]) => u > k0 + 1e-6 && u < k1 - 1e-6)
      .map(([u]) => row(u, many)),
    ...tail.reverse(),
  ];
  const across = (r: Row): [number, number][] => {
    const size = r.to - r.from;
    const d1 = (d: number) => Math.min((d * bv) / Math.max(bevel, 1e-6), size * 0.24);
    const [lo, hi] = [r.from + d1(edge[many - 1]![0]), r.to - d1(edge[many - 1]![0])];
    return [
      ...edge.map(([d], e): [number, number] => [r.from + d1(d), e]),
      ...folds.map((f): [number, number] => [Math.min(hi, Math.max(lo, f)), many]),
      ...edge.map(([d], e): [number, number] => [r.to - d1(d), e]).reverse(),
    ];
  };
  const down: number[][] = [];
  const skin: [number, number][][] = [];
  const under = (e: number, top: number) => {
    const h = edge[e]?.[1];
    return h === undefined ? 0 : h === null ? top + deep : -h;
  };
  const points = list.map((r, i) => {
    const top = mix(lift[0], lift[1], (r.u - first[0]) / span);
    const line = across(r);
    down.push(line.map(([, e]) => edge[Math.min(e, r.e)]?.[2] ?? 1));
    // The picture on it runs on down its sides.
    const x =
      (r.u - um) * eu +
      (i < many ? -1 : i >= list.length - many ? 1 : 0) * under(r.e, top) * Math.sign(du);
    skin.push(
      line.map(([v, e], j) => [
        x,
        (v - vm) * ev +
          (j < many ? -1 : j >= line.length - many ? 1 : 0) * under(e, top) * Math.sign(dv),
      ]),
    );
    return line.map(([v, e]) => place(r.u, v, top - under(Math.min(e, r.e), top)));
  });
  to.facets(
    points,
    (i, j) => skin[i]![j]!,
    { ...look, tone: (i, j) => look.tone * down[i]![j]! },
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

/** A surface that follows a line of corners round a body: `v` counts its faces. Where two meet, both say which way is out. */
export function folded(
  corners: (u: number) => readonly Range[],
  put: (u: number, x: number, y: number) => Vector3,
  lifts: (u: number) => number = () => 1,
  isClosed = true,
): Place {
  return (u, v, h) => {
    const all = corners(u);
    const n = all.length;
    const at = (k: number) =>
      isClosed ? all[((k % n) + n) % n]! : all[Math.min(n - 1, Math.max(0, k))]!;
    const out = (k: number): Range => {
      const [[x0, y0], [x1, y1]] = [at(k), at(k + 1)];
      const l = Math.max(1e-6, Math.hypot(x1 - x0, y1 - y0));
      return [(y1 - y0) / l, -(x1 - x0) / l];
    };
    const k = isClosed ? Math.floor(v + 1e-6) : Math.min(n - 2, Math.max(0, Math.floor(v + 1e-6)));
    const t = v - k;
    const [p, q] = [at(k), at(k + 1)];
    let [ox, oy] = out(k);
    if (t < 1e-5 && (isClosed || k > 0)) {
      const [mx, my] = out(k - 1);
      const s = Math.max(0.4, 1 + ox * mx + oy * my);
      [ox, oy] = [(ox + mx) / s, (oy + my) / s];
    }
    const lift = h * lifts(u);
    return put(u, mix(p[0], q[0], t) + ox * lift, mix(p[1], q[1], t) + oy * lift);
  };
}

/** How a stretch is clad: lower plates that close it, or upper ones that leave gaps and reach out over what lies beside them. */
export interface Clad {
  isHigh: boolean;
  /** How long a plate is, in units, how high it stands at its head and its tail, and how far its foot reaches down. */
  long: Range;
  head: Range;
  tail: Range;
  deep: number;
  bevel: number;
  /** How many of the upper plates there are, and how far they reach out, in faces. */
  share: number;
  over: number;
  /** How many units one step of `u` is. */
  scale: number;
  /** Where no upper plate may lie. */
  isTaken?: (u0: number, u1: number, v0: number, v1: number) => boolean;
}
export function clad(
  to: Skin,
  place: Place,
  [a0, a1]: Range,
  [v0, v1]: Range,
  c: Clad,
  rng: Rng,
): void {
  const folds = Array.from({ length: 14 }, (_, i) => i + 1).filter((f) => f > v0 && f < v1);
  const [least, most] = [c.long[0] / c.scale, c.long[1] / c.scale];
  const joint = 0.35 / c.scale;
  let a = a0;
  while (a < a1 - 1e-6) {
    let b = a + rng.range(least, most);
    if (b > a1 - least * 0.6) b = a1;
    const [from, until] = [a, b];
    a = b;
    if (c.isHigh && (rng.float() > c.share || c.isTaken?.(from, until, v0, v1))) continue;
    const long = until - from;
    const kind = rng.float() < 0.35 ? KIND.coat : KIND.ceramic;
    const tone = c.isHigh ? rng.range(0.85, 1.15) : rng.range(0.55, 0.85);
    const look: Look = { lot: rng.float(), kind, tone };
    if (!c.isHigh) {
      slab(to, place, {
        rows: [
          [from + joint, v0, v1],
          [until - joint, v0, v1],
        ],
        ...{ folds, lift: [c.head[0], c.tail[0]], deep: c.deep, bevel: c.bevel, look },
      });
      continue;
    }
    const wide = v1 - v0;
    const over = () => (rng.float() < 0.55 ? c.over * rng.range(0.3, 1) : -0.05 * rng.float());
    const [lo, hi, lo2, hi2] = [v0 - over(), v1 + over(), v0 - over(), v1 + over()];
    const cut = () => rng.range(0.04, 0.2) * wide;
    const [c0, c1, c2] = [cut(), cut(), cut()];
    // Its outline: a cut corner here, a step there, never the same on two plates.
    const step = rng.range(0.35, 0.65);
    slab(to, place, {
      rows: [
        [from + joint, lo + c0, hi - c1],
        [mix(from, until, 0.14), lo, hi],
        [mix(from, until, step), lo, hi],
        [mix(from, until, step + 0.07), lo2, hi2],
        [mix(from, until, 0.9), lo2, hi2],
        [until - joint + long * 0.05, lo2 + c2, hi2 - c0],
      ],
      ...{ folds, lift: [rng.range(...c.head), rng.range(...c.tail)] },
      ...{ deep: c.deep, bevel: c.bevel, look },
    });
    if (rng.float() > 0.5) continue;
    // A narrower shield on it.
    const k = rng.range(0.2, 0.45);
    const [p, q] = [mix(lo, hi, k), mix(lo, hi, k + rng.range(0.25, 0.4))];
    const [s, e] = [mix(from, until, rng.range(0.12, 0.3)), mix(from, until, rng.range(0.6, 0.85))];
    slab(to, place, {
      rows: [
        [s, mix(p, q, 0.3), q],
        [mix(s, e, 0.2), p, q],
        [mix(s, e, 0.75), p, q],
        [e, p, mix(p, q, 0.6)],
      ],
      folds: folds.filter((f) => f > p && f < q),
      ...{ lift: [c.head[1] + 0.5, c.tail[1] + 0.9], deep: 0, bevel: c.bevel * 0.8 },
      look: { ...look, lot: rng.float(), kind: KIND.ceramic },
    });
  }
}

/** Beams from one wall of a trench to the other, at uneven distances. */
export function beams(
  to: Skin,
  place: Place,
  [a0, a1]: Range,
  [v0, v1]: Range,
  o: { every: Range; thick: Range; high: Range; rng: Rng },
): void {
  const { every, thick, high, rng } = o;
  for (let a = a0 + every[0] * 0.3; a < a1 - thick[1]; a += rng.range(...every)) {
    const [w, h] = [rng.range(...thick), rng.range(...high)];
    const look: Look = { lot: rng.float(), kind: KIND.coat, tone: rng.range(0.5, 0.8) };
    box(to, place, [a, a + w], [v0, v1], [h - rng.range(1, 3), h], look);
    if (rng.float() < 0.6)
      box(
        to,
        place,
        [a - w * 0.4, a + w * 1.4],
        [mix(v0, v1, 0.3), mix(v0, v1, 0.62)],
        [h - 3, h + 0.5],
        {
          ...{ lot: rng.float(), kind: KIND.works, tone: 1 },
        },
      );
  }
}

/** A body with flat sides, turned about a line: how far along and how far out each ring of corners is. */
export function prism(
  to: Skin,
  line: readonly Range[],
  at: Vector3,
  way: Vector3,
  look: Look,
  { sides = 8, turn = 0, uneven = 0 } = {},
): void {
  const z = way.clone().normalize();
  const x = new Vector3(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
  x.normalize();
  const y = z.clone().cross(x);
  const points = Array.from({ length: sides + 1 }, (_, i) => {
    const a = turn + ((i % sides) / sides) * Math.PI * 2;
    const k = 1 + uneven * Math.sin((i % sides) * 2.3 + turn * 7);
    return line.map(([l, r]) =>
      at
        .clone()
        .addScaledVector(z, l)
        .addScaledVector(x, Math.cos(a) * r * k)
        .addScaledVector(y, Math.sin(a) * r * k),
    );
  });
  const wide = (Math.max(...line.map(([, r]) => r)) * Math.PI * 2) / sides;
  let far1 = 0;
  const along = line.map(([l, r], i) => {
    if (i) far1 += Math.hypot(l - line[i - 1]![0], r - line[i - 1]![1]);
    return far1;
  });
  to.facets(points, (i, j) => [i * wide, along[j]!], { ...look, tone: () => look.tone }, false);
}

/**
 * A weapon. On a toothed table that turns stand two cheeks, not alike, and between them a cradle in layered plates. It holds a slit in
 * nested frames, with a short blade above and a shorter one below it. Lines run from the table into its back. It turns about y and
 * looks along x.
 */
export function gun(): BufferGeometry {
  const to = new Skin();
  const look = (kind: number, tone: number, lot = 0.3): Look => ({ lot, kind, tone });
  const floor: Place = (x, z, h) => new Vector3(x, h, z);
  const up = new Vector3(0, 1, 0);
  const o = new Vector3();
  prism(
    to,
    [
      [-0.5, 1.62],
      [-0.06, 1.62],
      [0.02, 1.52],
      [0.02, 1.2],
      [0.16, 1.14],
      [0.22, 1.0],
      [0.22, 0.02],
    ],
    o,
    up,
    look(KIND.coat, 0.75),
    { sides: 16 },
  );
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const tooth: Place = (u, v, h) =>
      new Vector3(Math.cos(a) * h - Math.sin(a) * v, u, Math.sin(a) * h + Math.cos(a) * v);
    box(
      to,
      tooth,
      [-0.3, -0.12],
      [-0.09, 0.09],
      [1.6, 1.72],
      look(KIND.titanium, i % 5 ? 0.6 : 0.95, 0.7),
    );
  }
  // The cheeks. Each is a thick plate with a thinner one on it, a bearing, and small parts along its foot.
  for (const s of [-1, 1]) {
    const cheek: Place = (x, y, h) => new Vector3(x, y, s * (0.62 + h));
    const k = s > 0 ? 1 : 0.86;
    slab(to, cheek, {
      rows: [
        [-1.15 * k, 0.12, 0.62],
        [-0.72, 0.08, 1.12 * k],
        [0.12, 0.08, 1.3 * k],
        [0.74, 0.1, 0.82],
        [0.98 * k, 0.14, 0.42],
      ],
      ...{
        lift: [0.3, 0.3],
        deep: 0,
        bevel: 0.035,
        look: look(KIND.ceramic, 0.95, 0.21 + s * 0.1),
      },
    });
    slab(to, cheek, {
      rows: [
        [-0.84, 0.26, 0.6],
        [-0.5, 0.24, 0.9 * k],
        [-0.12, 0.5, 0.94 * k],
      ],
      ...{ lift: [0.38, 0.38], deep: 0, bevel: 0.025, look: look(KIND.coat, 1.1, 0.5 + s * 0.2) },
    });
    const side = new Vector3(0, 0, s);
    prism(
      to,
      [
        [0, 0.3],
        [0.1, 0.3],
        [0.14, 0.26],
        [0.14, 0.19],
        [0.09, 0.17],
        [0.09, 0.09],
        [0.17, 0.08],
        [0.17, 0.01],
      ],
      new Vector3(0.22, 0.66, s * 0.9),
      side,
      look(KIND.titanium, 0.8),
      { sides: 12 },
    );
    for (let i = 0; i < 7; i++)
      box(
        to,
        cheek,
        [-0.9 + i * 0.25, -0.76 + i * 0.25 + 0.04 * (i % 3)],
        [0.13, 0.2 + 0.05 * ((i * 5) % 3)],
        [0.28, 0.36 + 0.05 * ((i * 7) % 4)],
        look(i % 3 ? KIND.works : KIND.titanium, 0.9, i * 0.13),
      );
  }
  // The cradle: a dark body, plates over it with gaps between, and what shows in the gaps.
  box(to, floor, [-0.95, 0.78], [-0.55, 0.55], [0.3, 0.98], look(KIND.works, 0.8, 0.44), 0.16);
  for (const [x0, x1, h0, h1, z] of [
    [0.1, 0.92, 1.2, 0.94, 0.5],
    [-0.46, 0.04, 1.36, 1.24, 0.56],
    [-1.02, -0.52, 1.08, 1.3, 0.48],
  ] as const) {
    slab(to, floor, {
      rows: [
        [x0, -z * 0.72, z * 0.86],
        [mix(x0, x1, 0.3), -z, z],
        [mix(x0, x1, 0.8), -z, z * 0.9],
        [x1, -z * 0.6, z * 0.7],
      ],
      ...{
        folds: [0.08],
        lift: [h0, h1],
        deep: -0.8,
        bevel: 0.03,
        look: look(KIND.ceramic, 1.05, x1 * 0.4 + 0.5),
      },
    });
  }
  for (const [x, z, w, h] of [
    [-0.3, -0.12, 0.22, 1.43],
    [-0.02, 0.2, 0.12, 1.36],
    [-0.78, 0.1, 0.16, 1.32],
    [0.34, -0.22, 0.14, 1.26],
  ] as const)
    box(
      to,
      floor,
      [x - w, x + w * 0.6],
      [z - w * 0.4, z + w * 0.4],
      [0.9, h],
      look(KIND.titanium, 0.7, w),
      0.2,
    );
  // What it looks out of: three frames, each deeper than the last.
  const lip: Place = (u, v, h) => new Vector3(0.7 + h, 0.66 + u, v);
  for (const [r, w, h, t] of [
    [0.3, 0.46, 0.34, 0.9],
    [0.21, 0.38, 0.24, 0.6],
    [0.13, 0.31, 0.12, 0.35],
  ] as const) {
    const thick = 0.07;
    const l = look(KIND.coat, t, r);
    box(to, lip, [r - thick, r], [-w, w], [-0.2, h], l, 0.02);
    box(to, lip, [-r, -r + thick], [-w, w], [-0.2, h], l, 0.02);
    for (const s of [-1, 1])
      box(to, lip, [-r, r], s < 0 ? [-w, -w + thick] : [w - thick, w], [-0.2, h], l, 0.02);
  }
  box(to, lip, [-0.07, 0.07], [-0.25, 0.25], [-0.2, 0.04], look(KIND.fire, 1));
  slab(to, lip, {
    rows: [
      [0.3, -0.34, 0.26],
      [0.4, -0.38, 0.3],
      [0.5, -0.2, 0.2],
    ],
    ...{ lift: [0.86, 0.5], deep: 0.2, bevel: 0.03, look: look(KIND.titanium, 0.8, 0.9) },
  });
  slab(to, lip, {
    rows: [
      [-0.44, -0.16, 0.3],
      [-0.36, -0.2, 0.34],
      [-0.29, -0.14, 0.26],
    ],
    ...{ lift: [0.4, 0.56], deep: 0.2, bevel: 0.03, look: look(KIND.titanium, 0.6, 0.15) },
  });
  // Behind: plates that carry heat away, all of different height, and three lines down to the table.
  const back: Place = (u, v, h) => new Vector3(-0.9 - h, 0.66 + u, v);
  for (let i = 0; i < 9; i++) {
    const z = -0.42 + i * 0.105;
    box(
      to,
      back,
      [-0.24 + 0.05 * ((i * 3) % 4), 0.2 - 0.06 * ((i * 5) % 3)],
      [z, z + 0.04],
      [-0.1, 0.2 + 0.07 * ((i * 7) % 5)],
      look(KIND.graphite, 1.3, i * 0.1),
    );
  }
  for (const [z, x] of [
    [-0.3, -1.14],
    [-0.12, -1.26],
    [0.26, -1.2],
  ] as const) {
    box(
      to,
      floor,
      [x - 0.05, x + 0.05],
      [z - 0.05, z + 0.05],
      [0.1, 0.62],
      look(KIND.titanium, 0.7, 0.2),
    );
    box(
      to,
      floor,
      [x - 0.05, -0.8],
      [z - 0.05, z + 0.05],
      [0.56, 0.66],
      look(KIND.titanium, 0.7, 0.2),
    );
    box(
      to,
      floor,
      [x - 0.09, x + 0.09],
      [z - 0.09, z + 0.09],
      [0.1, 0.26],
      look(KIND.coat, 1, 0.6),
    );
  }
  return to.done();
}
