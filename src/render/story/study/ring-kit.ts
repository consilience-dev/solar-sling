import { type BufferGeometry, Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { KIND } from './look';
import { Skin } from './shell';

/**
 * What the enemy's ring is built of: plates of armour that lie on any curved surface, banks of louvres, and machinery that fills
 * a recess without a gap. A surface is a function: two places on it, and how high above it.
 */
const TUNING = {
  /** How dark the foot of a plate is, where no light reaches, and its rounded edge. */
  shade: { foot: 0.22, edge: 0.82 },
  /** Edges rounder than this get one more step. */
  fine: 0.3,
  /** Machinery: the space between two blocks, how deep a plate's foot goes, and how round its edges are. */
  block: { gap: 0.28, deep: 1.6, bevel: 0.22 },
} as const;
export type Place = (u: number, v: number, h: number) => Vector3;
export type Range = readonly [number, number];
export type Look = { lot: number; kind: number; tone: number | readonly [number, number, number] };

export interface Tile {
  /** How high it stands where it begins and where it ends: so each plate laps over the next. */
  lift: Range;
  deep: number;
  /** How round its edges are. */
  bevel: number;
  /** In how many pieces it follows the surface. */
  cuts?: readonly [number, number];
  look: Look;
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Lays one plate on a surface. Its sides may run aslant: `v` can say for each `u` from where to where it is wide. */
export function tile(
  to: Skin,
  place: Place,
  [u0, u1]: Range,
  v: Range | ((u: number) => Range),
  { lift, deep, bevel, cuts = [1, 1], look }: Tile,
): void {
  const wide = typeof v === 'function' ? v : () => v;
  const [vm0, vm1] = wide((u0 + u1) / 2);
  const mid = place((u0 + u1) / 2, (vm0 + vm1) / 2, 0);
  const long = place(u0, (vm0 + vm1) / 2, 0).distanceTo(place(u1, (vm0 + vm1) / 2, 0));
  const across = place((u0 + u1) / 2, vm0, 0).distanceTo(mid) * 2;
  const [bu, bv] = [bevel / Math.max(long, 1e-6), bevel / Math.max(across, 1e-6)].map((b) =>
    Math.min(b, 0.3),
  ) as [number, number];
  /** Small edges are one slant, not a curve: nobody can tell. */
  const isFine = bevel >= TUNING.fine;
  const steps = (many: number, b: number): [number, number][] => [
    [0, 2],
    [0, 1],
    ...(isFine ? [[b * 0.3, 0.3] as [number, number]] : []),
    ...Array.from({ length: many + 1 }, (_, i): [number, number] => [mix(b, 1 - b, i / many), 0]),
    ...(isFine ? [[1 - b * 0.3, 0.3] as [number, number]] : []),
    [1, 1],
    [1, 2],
  ];
  const [rows, columns] = [steps(cuts[0], bu), steps(cuts[1], bv)];
  const points = rows.map(([s, down]) => {
    const u = mix(u0, u1, s);
    const [a, b] = wide(u);
    return columns.map(([t, low]) => {
      const k = Math.max(down, low);
      const top = mix(lift[0], lift[1], s);
      return place(u, mix(a, b, t), k > 1 ? -deep : top - k * bevel);
    });
  });
  const dark = (i: number, j: number) => {
    const k = Math.max(rows[i]![1], columns[j]![1]);
    return k > 1 ? TUNING.shade.foot : k === 1 ? TUNING.shade.edge : 1;
  };
  // Which way is out: the surface says it by what is higher.
  const e = 0.01;
  const [um, vm] = [(u0 + u1) / 2, (vm0 + vm1) / 2];
  const du = place(um + e * (u1 - u0), vm, 0).sub(mid);
  const dv = place(um, vm + e * (vm1 - vm0), 0).sub(mid);
  const isTurned = du.cross(dv).dot(place(um, vm, 1).sub(mid)) > 0;
  const last = columns.length - 1;
  const col = (j: number) => (isTurned ? last - j : j);
  const { tone } = look;
  to.grid(
    isTurned ? points.map((r) => [...r].reverse()) : points,
    (i, j) => [rows[i]![0] * long, columns[col(j)]![0] * across],
    {
      ...look,
      tone: (i, j) => {
        const k = dark(i, col(j));
        return typeof tone === 'number' ? tone * k : [tone[0] * k, tone[1] * k, tone[2] * k];
      },
    },
    null,
  );
}

/** A bank of louvres: slats that lean, each over the next. */
export function louvres(
  to: Skin,
  place: Place,
  [u0, u1]: Range,
  v: Range,
  many: number,
  size: number,
  look: Look,
) {
  for (let i = 0; i < many; i++) {
    const [a, b] = [mix(u0, u1, (i + 0.12) / many), mix(u0, u1, (i + 0.8) / many)];
    tile(to, place, [a, b], v, {
      lift: [-0.9 * size, 0.55 * size],
      deep: 1.6 * size,
      bevel: 0.14 * size,
      cuts: [1, 6],
      look,
    });
  }
}

/** Machinery that fills a recess: one block beside the other, split again and again, each at its own height. */
export function machinery(
  to: Skin,
  place: Place,
  [u0, u1]: Range,
  [v0, v1]: Range,
  {
    least,
    high,
    rng,
    tones = [0.5, 1.15],
  }: { least: number; high: Range; rng: Rng; tones?: Range },
): void {
  const [um, vm] = [(u0 + u1) / 2, (v0 + v1) / 2];
  const long = place(u0, vm, 0).distanceTo(place(u1, vm, 0));
  const across = place(um, v0, 0).distanceTo(place(um, v1, 0));
  const { gap, deep, bevel } = TUNING.block;
  const goesLong = long > across * rng.range(0.7, 1.6);
  const size = goesLong ? long : across;
  if (size > least * 2 && (Math.max(long, across) > least * 4.5 || rng.float() < 0.72)) {
    const k = rng.range(0.32, 0.68);
    const more = { least, high, rng, tones };
    if (goesLong) {
      const m = mix(u0, u1, k);
      machinery(to, place, [u0, m], [v0, v1], more);
      machinery(to, place, [m, u1], [v0, v1], more);
    } else {
      const m = mix(v0, v1, k);
      machinery(to, place, [u0, u1], [v0, m], more);
      machinery(to, place, [u0, u1], [m, v1], more);
    }
    return;
  }
  const [gu, gv] = [(gap / long) * (u1 - u0), (gap / across) * (v1 - v0)];
  const [us, vs]: [Range, Range] = [
    [u0 + gu, u1 - gu],
    [v0 + gv, v1 - gv],
  ];
  const h = mix(high[0], high[1], rng.float() ** 1.6);
  const dice = rng.float();
  const look: Look = {
    lot: rng.float(),
    kind: dice < 0.2 ? KIND.titanium : dice < 0.6 ? KIND.coat : KIND.works,
    tone: rng.range(tones[0], tones[1]) * (dice < 0.2 ? 0.7 : 1),
  };
  if (dice > 0.78 && long > least && across > least * 0.8) {
    // Cooling fins, thin and close.
    const many = Math.max(3, Math.round(long / 0.85));
    for (let i = 0; i < many; i++)
      tile(to, place, [mix(us[0], us[1], i / many), mix(us[0], us[1], (i + 0.5) / many)], vs, {
        ...{ lift: [h, h], deep, bevel: 0.1, look: { ...look, kind: KIND.titanium, tone: 0.62 } },
      });
    return;
  }
  tile(to, place, us, vs, { lift: [h, h], deep, bevel, look });
  // A smaller lid on the larger ones.
  if (Math.min(long, across) > least * 0.9)
    tile(
      to,
      place,
      [mix(us[0], us[1], 0.16), mix(us[0], us[1], 0.7)],
      [mix(vs[0], vs[1], 0.2), mix(vs[0], vs[1], 0.8)],
      {
        ...{
          lift: [h + 0.35, h + 0.35],
          deep: 0,
          bevel: 0.14,
          look: { ...look, lot: rng.float(), tone: 0.9 },
        },
      },
    );
}

/** A pipe through some places, round and smooth. */
export function tube(to: Skin, path: readonly Vector3[], r: number, look: Look, sides = 10): void {
  const up = new Vector3();
  const points = path.map((p, i) => {
    const way = path[Math.min(i + 1, path.length - 1)]!.clone()
      .sub(path[Math.max(i - 1, 0)]!)
      .normalize();
    if (i === 0) up.set(0.31, 0.52, 0.8).addScaledVector(way, -way.dot(up));
    up.addScaledVector(way, -way.dot(up)).normalize();
    const x = up.clone().cross(way);
    return Array.from({ length: sides + 1 }, (_, j) => {
      const a = (j / sides) * Math.PI * 2;
      return p
        .clone()
        .addScaledVector(up, Math.cos(a) * r)
        .addScaledVector(x, Math.sin(a) * r);
    });
  });
  let far = 0;
  const along = path.map((p, i) => (far += i ? p.distanceTo(path[i - 1]!) : 0));
  to.grid(points, (i, j) => [along[i]!, (j / sides) * r * 6.28], look, null, true);
}

/** A light tube has no skin: only its places count. */
export function plainTube(path: readonly Vector3[], r: number): BufferGeometry {
  const s = new Skin();
  tube(s, path, r, { lot: 0, kind: 0, tone: 1 }, 8);
  const g = s.done();
  g.deleteAttribute('aPlate');
  g.deleteAttribute('color');
  return g;
}

/** A small gun: a low dome in a ring, with two short barrels. It stands on y and points along x. */
export function gun(): BufferGeometry {
  const to = new Skin();
  const up = new Vector3(0, 1, 0);
  const look = (kind: number, tone: number): Look => ({ lot: tone, kind, tone });
  const o = new Vector3();
  to.turned(
    [
      [-0.4, 3.1],
      [0.3, 3.1],
      [0.5, 2.9],
      [0.55, 2.5],
    ],
    o,
    up,
    look(KIND.titanium, 0.6),
    { sides: 28 },
  );
  to.turned(
    [
      [0.5, 2.6],
      [0.9, 2.55],
      [1.5, 2.1],
      [1.95, 1.3],
      [2.1, 0.05],
    ],
    o,
    up,
    look(KIND.ceramic, 1),
    { sides: 28, corner: 2.6 },
  );
  for (const s of [-1, 1]) {
    const from = new Vector3(0.6, 1.15, s * 0.75);
    const way = new Vector3(1, 0.13, 0);
    to.turned(
      [
        [0, 0.72],
        [1.9, 0.66],
        [2, 0.5],
        [2.2, 0.36],
        [4.4, 0.3],
        [4.45, 0.42],
        [5.1, 0.42],
        [5.15, 0.2],
        [4.9, 0.02],
      ],
      from,
      way,
      look(KIND.titanium, 0.5),
      { sides: 14 },
    );
  }
  return to.done();
}
