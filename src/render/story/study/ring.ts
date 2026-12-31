import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { Rng } from '@/contracts/core-api';
import { derive, makeRng } from '@/core/prng';
import { Faces, strut } from './armour';
import { clutter, plating, type Sheen } from './hull';
import { KIND } from './look';
import { Skin } from './shell';

/**
 * The enemy in the new look: a machine, not a beast. Two plain steel arms that a long body holds from above, a stem, and at
 * its end a ball of glass with a fire in it. It is as large as the claw before, lies in the same place, and opens the same way.
 * One unit is 10 m. It lies in the xy plane, open toward -y, and its front is +z.
 */
export const RING = {
  r: 230,
  open: 0.52,
  /** Half as thick as an arm is at the top and at its end, outward and along z. */
  out: [27, 13],
  deep: [30, 14],
  /** The ball, and the mount round it. */
  ball: 16,
} as const;
const TUNING = {
  /** Dark steel; see KIND in look.ts. */
  base: ['#2f3032', '#444548', '#8c8c8c', '#353638', '#1b1b1b', '#6a5a4a'],
  sheen: [0.32, 0.36, 0.55, 0.5] as Sheen,
  scale: 7,
  /** Long smooth sheets in rows that follow each part: how long and how wide. */
  rows: [88, 27] as [number, number],
  /** Corners round an arm, and how far apart its rings of corners stand, in radians. */
  arm: { around: 60, step: 0.018, square: 2.5 },
  /** The joints between its sections: how long those are at least and at most, how wide and how deep the joint is. */
  joint: { long: [0.5, 0.85], wide: 0.003, deep: 0.6 },
  /** The slot along the inner edge in which the lamps lie: half as wide as this share of the arm, and how deep. */
  slot: { wide: 0.3, deep: 2.6 },
  /** The stretch of each arm where the armour is left off: from and to, in radians from the top. */
  bare: { left: [0.82, 1.36], right: [1.22, 1.7] },
  lamps: { every: 6.6, size: [2.6, 0.6, 0.9], color: [7.5, 3.0, 0.62], gone: 0.24 },
  /** The body over the arms, from the front to the back: place, half width, how high and how deep. */
  body: [
    [50, 48, 27, 20],
    [22, 68, 35, 30],
    [-30, 69, 39, 48],
    [-90, 64, 40, 54],
    [-170, 54, 39, 42],
    [-260, 43, 36, 28],
    [-345, 32, 32, 15],
  ] as [number, number, number, number][],
  bodyAt: 28,
  /** The open hold in its back: from where to where, how wide it is against the body, and how deep. */
  hold: { from: -128, to: -330, ends: 40, wide: 0.62, deep: 27 },
  /** The open band along each side of the body, where machinery lies bare: from where to where, how its ends close, how high above and below the edge of the roof, and how deep. */
  band: { from: -34, to: -300, ends: 16, above: -2, below: 0.52, deep: 9 },
  /** Each hard edge is rounded by so much. */
  bevel: 1.5,
} as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
/** Half as thick as an arm is at a share of its length. */
const thickAt = (t: number, [top, end]: readonly [number, number]) => mix(top, end, t ** 1.9);

/** A place on an arm: `a` from the top, positive toward +x, `u` outward from the middle of the arm, `v` along z. */
const onArm = (a: number, u: number, v: number) =>
  new Vector3(Math.sin(a) * (RING.r + u), Math.cos(a) * (RING.r + u), v);

/** The section of an arm: nearly round, flat along the inner edge, with a slot there. From one lip of the slot round to the other. */
function section(t: number, grow: number): [number, number][] {
  const { around, square } = TUNING.arm;
  const [ru, rv] = [thickAt(t, RING.out) + grow, thickAt(t, RING.deep) + grow];
  const half = Math.asin(TUNING.slot.wide);
  const out: [number, number][] = [];
  for (let i = 0; i <= around; i++) {
    const p = -Math.PI + half + (i / around) * (2 * Math.PI - 2 * half);
    const [c, s] = [Math.cos(p), Math.sin(p)];
    const k = (Math.abs(c) ** square + Math.abs(s) ** square) ** (-1 / square);
    out.push([Math.max(c * k, -0.86) * ru, s * k * rv]);
  }
  return out;
}

/** The same strip seen from the side it should be seen from: the two arms mirror each other, so one of them is turned. */
const turnedFor = <T>(isTurned: boolean, rows: T[][]) =>
  isTurned ? rows.map((r) => [...r].reverse()) : rows;

/** One stretch of armour on an arm, `from` to `to`, with rounded ends. */
function sleeve(
  to: Skin,
  side: number,
  [a0, a1]: readonly [number, number],
  lot: number,
  tone: number,
) {
  const end = Math.PI - RING.open;
  const { step } = TUNING.arm;
  const { deep, wide } = TUNING.joint;
  const many = Math.max(2, Math.round((a1 - a0) / step));
  const rows: [number, number][] = [
    [a0, -deep * 2.4],
    [a0, -deep],
    [a0 + wide * 0.35, -deep * 0.3],
  ];
  for (let i = 0; i <= many; i++) rows.push([mix(a0 + wide, a1 - wide, i / many), 0]);
  rows.push([a1 - wide * 0.35, -deep * 0.3], [a1, -deep], [a1, -deep * 2.4]);
  const girth = [0];
  const first = section(a0 / end, 0);
  for (let j = 1; j < first.length; j++)
    girth.push(
      girth[j - 1]! + Math.hypot(first[j]![0] - first[j - 1]![0], first[j]![1] - first[j - 1]![1]),
    );
  const points = rows.map(([a, grow]) =>
    section(a / end, grow).map(([u, v]) => onArm(side * a, u, v)),
  );
  // The middle of the row looks outward.
  if (side < 0) girth.reverse();
  to.grid(
    turnedFor(side < 0, points),
    (i, j) => [rows[i]![0] * RING.r, girth[j]!],
    { lot, kind: KIND.ceramic, tone },
    null,
  );
}

/** What lies in the slot along the inner edge: a dark bed with lamps in it. */
function slot(to: Skin, side: number, lamps: BufferGeometry[], rng: Rng) {
  const end = Math.PI - RING.open;
  const { deep, wide } = TUNING.slot;
  const { step } = TUNING.arm;
  const many = Math.round(end / step);
  const at = (i: number) => {
    const a = (i / many) * end;
    const [ru, rv] = [thickAt(a / end, RING.out), thickAt(a / end, RING.deep)];
    return { a, low: -0.86 * ru, half: rv * wide * 1.25 };
  };
  const points = Array.from({ length: many + 1 }, (_, i) => {
    const { a, low, half } = at(i);
    return [
      [low + 1, -half],
      [low + deep, -half],
      [low + deep, half],
      [low + 1, half],
    ].map(([u, v]) => onArm(side * a, u!, v!));
  });
  to.grid(
    turnedFor(side > 0, points),
    (i, j) => [i * step * RING.r, j * 5],
    { lot: 0.4, kind: KIND.works, tone: 0.7 },
    null,
  );
  const { every, size, gone } = TUNING.lamps;
  const count = Math.floor((end * RING.r) / every);
  for (let i = 3; i < count - 1; i++) {
    if (rng.float() < gone) continue;
    const a = ((i + 0.5) / count) * end;
    const low = -0.86 * thickAt(a / end, RING.out);
    const g = new BoxGeometry(size[0] * rng.range(0.6, 1.1), size[1], size[2]).toNonIndexed();
    g.applyMatrix4(new Matrix4().makeRotationZ(-side * a));
    const p = onArm(side * a, low + deep - 0.6, 0);
    lamps.push(g.translate(p.x, p.y, p.z));
  }
}

/** Where the armour is left off: ribs, girders, crosses between them, pipes round a core, and one ribbed panel. */
function bones(side: number, [a0, a1]: readonly [number, number], bars: Faces, to: Skin, rng: Rng) {
  const end = Math.PI - RING.open;
  const place = (a: number, p: number, k: number) => {
    const [ru, rv] = [thickAt(a / end, RING.out), thickAt(a / end, RING.deep)];
    const [c, s] = [Math.cos(p), Math.sin(p)];
    const q = (Math.abs(c) ** 2.5 + Math.abs(s) ** 2.5) ** -0.4 * k;
    return onArm(side * a, Math.max(c * q, -0.84) * ru, s * q * rv);
  };
  // The core: a dark tube with bands, and pipes of many sizes along it.
  const long = 26;
  const core = Array.from({ length: long + 1 }, (_, i) =>
    Array.from({ length: 25 }, (_, j) =>
      place(mix(a0 - 0.02, a1 + 0.02, i / long), (j / 24) * Math.PI * 2, i % 4 === 0 ? 0.76 : 0.7),
    ),
  );
  to.grid(
    turnedFor(side < 0, core),
    (i, j) => [i * 5, j * 4],
    { lot: 0.7, kind: KIND.works, tone: 0.55 },
    null,
    true,
  );
  const run = (p: number, k: number, r: number, tone: number, steps = 12) => {
    for (let i = 0; i < steps; i++)
      strut(
        place(mix(a0, a1, i / steps), p, k),
        place(mix(a0, a1, (i + 1) / steps), p, k),
        ...([r, bars, tone] as const),
      );
  };
  for (let i = 0; i < 18; i++)
    run(rng.range(-2.6, 2.6), rng.range(0.74, 0.88), rng.range(0.25, 0.9), rng.range(0.5, 1.9));
  // Long girders on the outside, ribs across them, and crosses in each field.
  const girders = [-2.45, -1.75, -1.05, -0.35, 0.35, 1.05, 1.75, 2.45];
  for (const p of girders) run(p, 0.97, 0.85, 1.25);
  const fields = Math.max(4, Math.round((a1 - a0) / 0.062));
  for (let i = 0; i <= fields; i++) {
    const a = mix(a0, a1, i / fields);
    for (let j = 0; j + 1 < girders.length; j++) {
      const [p, q] = [girders[j]!, girders[j + 1]!];
      const mid = (p + q) / 2;
      strut(place(a, p, 0.97), place(a, mid, 0.97), 0.7, bars, 1.15);
      strut(place(a, mid, 0.97), place(a, q, 0.97), 0.7, bars, 1.15);
      if (i === fields) continue;
      const b = mix(a0, a1, (i + 1) / fields);
      const isTurned = (i + j) % 2 === 0;
      strut(place(a, isTurned ? p : q, 0.94), place(b, isTurned ? q : p, 0.94), 0.42, bars, 0.95);
      if (rng.float() < 0.5)
        strut(place(a, isTurned ? q : p, 0.92), place(b, isTurned ? p : q, 0.92), 0.36, bars, 0.8);
    }
  }
  // The panel: pale metal in fine waves, on the front and the outer side.
  const [p0, p1] = [mix(a0, a1, 0.27), mix(a0, a1, 0.74)];
  const waves = 22;
  for (const from of [0.5, -1.85]) {
    const rows = Array.from({ length: waves * 4 + 1 }, (_, i) => {
      const a = mix(p0, p1, i / (waves * 4));
      const lift = [0, 0.03, 0.03, 0][i % 4]!;
      return Array.from({ length: 9 }, (_, j) => place(a, from + (j / 8) * 1.35, 1.0 + lift));
    });
    to.grid(
      rows,
      (i, j) => [i * 1.2, j * 3],
      { lot: 0.2 + from * 0.01, kind: KIND.titanium, tone: 1 },
      onArm((side * (a0 + a1)) / 2, 0, 0).setZ(from > 0 ? RING.r : -RING.r),
    );
  }
}

/** Half as wide as the body is at a place, and how deep. */
function sizeAt(z: number): [number, number] {
  const { body } = TUNING;
  let i = 0;
  while (i < body.length - 2 && z < body[i + 1]![0]) i++;
  const [p, q] = [body[i]!, body[i + 1]!];
  const k = clamp((z - p[0]) / (q[0] - p[0]));
  return [mix(p[1], q[1], k), mix(p[3], q[3], k)];
}

/** The section of the body at a place, with the hold cut into its back. Each corner is rounded. */
function hullAt(z: number): Vector2[] {
  const { body, hold, band, bevel } = TUNING;
  let i = 0;
  while (i < body.length - 2 && z < body[i + 1]![0]) i++;
  const [p, q] = [body[i]!, body[i + 1]!];
  const k = clamp((z - p[0]) / (q[0] - p[0]));
  const [w, t, b] = [1, 2, 3].map((n) => mix(p[n]!, q[n]!, k)) as [number, number, number];
  const into = clamp(Math.min(hold.from - z, z - hold.to) / hold.ends);
  const inner = Math.max(0.02, w * hold.wide * into);
  const floor = t - hold.deep * clamp(into * 6);
  const sunk = 0.3 + band.deep * clamp(Math.min(band.from - z, z - band.to) / band.ends);
  const half: [number, number][] = [
    [0, floor],
    [inner * 0.86, floor],
    [inner, t],
    [w * 0.62, t],
    [w, t - w * 0.36],
    [w, band.above],
    [w - sunk, band.above - sunk * 0.15],
    [w * 0.98 - sunk, -b * band.below],
    [w * 0.98, -b * band.below - 0.5],
    [w * 0.52, -b],
    [0, -b],
  ];
  const out: Vector2[] = [];
  half.forEach(([x, y], n) => {
    if (n === 0 || n === half.length - 1) {
      out.push(new Vector2(x, y));
      return;
    }
    const [a, c] = [half[n - 1]!, half[n + 1]!];
    const near = (o: readonly [number, number]) => {
      const l = Math.hypot(o[0] - x, o[1] - y);
      const s = Math.min(bevel, l * 0.4) / Math.max(l, 1e-6);
      return new Vector2(x + (o[0] - x) * s, y + (o[1] - y) * s);
    };
    const [m0, m1] = [near(a), near(c)];
    out.push(m0, new Vector2((m0.x + m1.x + 2 * x) / 4, (m0.y + m1.y + 2 * y) / 4), m1);
  });
  return out;
}

/** The long body: its shell in sections, its flat ends, and what lies in the open hold. */
function hull(plates: Skin, works: Skin, bars: Faces, rng: Rng) {
  const { body, bodyAt, hold } = TUNING;
  const [front, back] = [body[0]![0], body.at(-1)![0]];
  const y = RING.r + bodyAt;
  const stops = [front, 20, -110, -330, back];
  const ring = (z: number, small: number, side: number) =>
    hullAt(z).map((p) => {
      const mid = 6;
      return new Vector3(side * p.x * small, y + mid + (p.y - mid) * small, z);
    });
  for (const side of [-1, 1])
    for (let i = 0; i + 1 < stops.length; i++) {
      const [z0, z1] = [stops[i]!, stops[i + 1]!];
      const many = Math.max(1, Math.round((z0 - z1) / 9));
      const rows: [number, number][] = [
        [z0, 0.97],
        [z0, 0.988],
      ];
      for (let k = 0; k <= many; k++) rows.push([mix(z0 - 0.7, z1 + 0.7, k / many), 1]);
      rows.push([z1, 0.988], [z1, 0.97]);
      const points = rows.map(([z, small]) => ring(z, small, side));
      const wide = [0];
      const line = hullAt((z0 + z1) / 2);
      for (let j = 1; j < line.length; j++)
        wide.push(wide[j - 1]! + line[j]!.distanceTo(line[j - 1]!));
      // Its largest faces look to the side.
      plates.grid(
        points,
        (k, j) => [rows[k]![0], wide[j]!],
        {
          lot: rng.float(),
          kind: i % 3 === 1 ? KIND.coat : KIND.ceramic,
          tone: rng.range(0.9, 1.05),
        },
        new Vector3(side, 0.3, 0),
      );
    }
  // The mouth at its front is lined, for one looks into it.
  for (const side of [-1, 1])
    works.grid(
      [front, front - 8, front - 16].map((z) => ring(z, 0.97, side)),
      (k, j) => [k * 8, j * 3],
      { lot: 0.5, kind: KIND.works, tone: 0.8 },
      new Vector3(-side, 0, 0),
    );
  // In the mouth: posts, and pipes that run across behind them.
  for (let i = 0; i < 26; i++) {
    const [x, w] = [rng.range(-28, 28), rng.range(8, 34)];
    const [h, z] = [y + rng.range(-11, 17), front - rng.range(2, 12)];
    if (i % 3 === 0)
      strut(new Vector3(x, y - 14, z), new Vector3(x, y + 20, z), rng.range(0.7, 1.7), bars, 1.5);
    else
      strut(
        new Vector3(x - w / 2, h, z),
        new Vector3(x + w / 2, h, z),
        rng.range(0.4, 1.5),
        bars,
        rng.range(0.9, 2.4),
      );
  }
  // Flat ends.
  for (const [z, way] of [
    [front - 15, 1],
    [back + 1, -1],
  ] as const) {
    const half = hullAt(z);
    const all = [...half, ...[...half].reverse().map((p) => new Vector2(-p.x, p.y))];
    const flat = all.filter((p, i) => i === 0 || p.distanceTo(all[i - 1]!) > 0.05);
    if (flat[0]!.distanceTo(flat.at(-1)!) < 0.05) flat.pop();
    flat.push(flat[0]!);
    const edge = flat.map((p) => new Vector3(p.x * 0.97, y + 6 + (p.y - 6) * 0.97, z));
    const mid = edge.map(() => new Vector3(0, y, z));
    const across = (_: number, j: number) => [edge[j]!.x, edge[j]!.y] as const;
    works.grid(
      [edge, mid],
      (k, j) => (k ? [0, y] : across(k, j)),
      { lot: 0.3, kind: KIND.ceramic, tone: 0.8 },
      new Vector3(0, 0, way),
    );
  }
  // In the hold: a row of drums of old bronze, pipes from one to the next, and frames across.
  const bronze: readonly [number, number, number] = [1.0, 0.76, 0.46];
  let z = hold.from - 28;
  while (z > hold.to + 36) {
    const long = rng.range(14, 30);
    const r = rng.range(9, 12.5);
    const x = rng.range(-5, 5);
    const at = new Vector3(x, y + 23, z);
    const line: [number, number][] = [
      ...([
        [0, 0.05],
        [0, r * 0.7],
        [1.5, r * 0.9],
        [3, r],
        [long * 0.35, r],
        [long * 0.36, r * 1.12],
      ] as [number, number][]),
      ...([
        [long * 0.44, r * 1.12],
        [long * 0.45, r],
        [long - 3, r],
        [long - 1, r * 0.8],
        [long, 0.05],
      ] as [number, number][]),
    ];
    works.turned(
      line,
      at,
      new Vector3(0, 0, -1),
      { lot: rng.float(), kind: KIND.titanium, tone: bronze },
      { sides: 28 },
    );
    for (let k = 0; k < 5; k++) {
      const p = new Vector3(rng.range(-20, 20), y + rng.range(16, 32), z + 6);
      strut(
        p,
        p.clone().add(new Vector3(rng.range(-3, 3), rng.range(-2, 2), -long - 16)),
        rng.range(0.4, 1.3),
        bars,
        rng.range(0.7, 2.2),
      );
    }
    strut(new Vector3(-20, y + 31, z + 4), new Vector3(20, y + 31, z + 4), 0.9, bars, 1.2);
    z -= long + rng.range(4, 12);
  }
}

/** The stem, and the round mount that holds the ball. */
function mount(to: Skin, rng: Rng) {
  const down = new Vector3(0, -1, 0);
  const top = RING.r + 6;
  const ball = RING.ball;
  const long = top - ball - 7;
  const look = (kind: number, tone: number) => ({ lot: rng.float(), kind, tone });
  to.turned(
    [
      [0, 9.6],
      [long * 0.3, 8.6],
      [long * 0.7, 7.2],
      [long - 1, 6.4],
      [long, 5.6],
    ],
    ...([
      new Vector3(0, top, 0),
      down,
      look(KIND.coat, 0.6),
      { sides: 40, corner: 5, wide: [1, 0.86] },
    ] as const),
  );
  to.turned(
    [
      [-6, 6],
      [-5.6, 8],
      [-2, 8.6],
      [-1.6, 9.6],
      [1.6, 10.4],
      [3.4, 9.4],
      [6, 9],
    ],
    ...([new Vector3(0, top - long, 0), down, look(KIND.titanium, 0.62), { sides: 36 }] as const),
  );
  // The hoop, seen from the front, and a cup behind the ball.
  const hoop = (r: number, tube: number, z: number, deep: number, kind: number, tone: number) =>
    to.grid(
      Array.from({ length: 73 }, (_, i) => {
        const a = (i / 72) * Math.PI * 2;
        return Array.from({ length: 17 }, (_, j) => {
          const b = (j / 16) * Math.PI * 2;
          const q = (Math.abs(Math.cos(b)) ** 3.4 + Math.abs(Math.sin(b)) ** 3.4) ** (-1 / 3.4);
          const far = r + Math.cos(b) * q * tube;
          return new Vector3(Math.sin(a) * far, Math.cos(a) * far, z + Math.sin(b) * q * deep);
        });
      }),
      (i, j) => [(i / 72) * r * 6.28, j * 1.2],
      look(kind, tone),
      null,
      true,
    );
  hoop(ball + 4.4, 2.9, -1, 5.6, KIND.ceramic, 1.1);
  hoop(ball + 1.5, 0.8, 3.2, 1.2, KIND.titanium, 0.8);
  to.turned(
    [
      [-1, ball + 3],
      [5, ball + 2.6],
      [11, ball - 2],
      [16, ball - 8],
      [18.5, ball - 13],
      [19, 0.05],
    ],
    ...([
      new Vector3(0, 0, -5),
      new Vector3(0, 0, -1),
      look(KIND.coat, 0.9),
      { sides: 48 },
    ] as const),
  );
  for (const s of [-1, 1])
    to.turned(
      [
        [-3, 5],
        [0, 6.2],
        [1, 6.2],
        [1.4, 5.2],
        [3.6, 5.2],
        [4, 6],
        [6.4, 6],
        [7.2, 5.2],
        [7.2, 2.4],
        [6.2, 2.2],
        [6.2, 0.05],
      ],
      ...([
        new Vector3(s * (ball + 5.6), 0, -1),
        new Vector3(s, 0, 0),
        look(KIND.titanium, 0.6),
        { sides: 32 },
      ] as const),
    );
}

export function ring(): Group {
  const ship = new Group();
  const rng = makeRng(derive(0, 'enemy-ring'));
  const { base, sheen, scale, rows, bare, joint } = TUNING;
  const steel = plating({
    ...{ color: '#ffffff', cell: 11, windows: 0 },
    skin: { base, sheen, scale, rows, finer: 2 },
  });
  const lamp = new MeshBasicMaterial({ color: new Color(...TUNING.lamps.color) });
  const add = (g: BufferGeometry, m: Material = steel, kind?: number) => {
    const mesh = new Mesh(g, m);
    if (kind !== undefined) mesh.userData.kind = kind;
    ship.add(mesh);
    return mesh;
  };
  const end = Math.PI - RING.open;
  const [plates, works, bars] = [new Skin(), new Skin(), new Faces(false)];
  const lamps: BufferGeometry[] = [];
  // Long stretches of two steels.
  const tones = [1, 0.76, 0.92];
  let count = 0;
  for (const side of [-1, 1]) {
    const [b0, b1] = side < 0 ? bare.left : bare.right;
    let a = 0;
    while (a < end - 1e-6) {
      if (Math.abs(a - b0) < 1e-6) {
        bones(side, [b0, b1], bars, works, rng);
        a = b1;
        continue;
      }
      const stop = a < b0 ? b0 : end;
      let next = a + rng.range(joint.long[0], joint.long[1]);
      if (stop - next < joint.long[0]) next = stop;
      sleeve(plates, side, [a, next], rng.float(), tones[count++ % tones.length]!);
      a = next;
    }
    slot(works, side, lamps, rng);
    // The blunt end, with a hatch in it.
    const cap = (grow: number, sink: number) => {
      const ringOf = section(1, grow);
      const at = side * (end + sink / RING.r);
      return ringOf.map(([u, v]) => onArm(at, u, v));
    };
    const mid = onArm(side * end, 0, 0);
    const way = new Vector3(Math.cos(end) * side, -Math.sin(end), 0);
    const center = (sink: number) => cap(0, 0).map(() => mid.clone().addScaledVector(way, sink));
    works.grid(
      [cap(-1.2, 0), cap(-1.8, 1.2), cap(-3.4, 1.2), cap(-3.6, 0.2), center(0.2)],
      (i, j) => [i * 2, j],
      { lot: 0.6, kind: KIND.coat, tone: 0.9 },
      way,
    );
    // Small housings on the armour, few and in no order.
    for (let i = 0; i < 9; i++) {
      const at = rng.range(0.3, end - 0.1);
      if (at > b0 - 0.05 && at < b1 + 0.05) continue;
      const p = rng.range(-2, 2);
      const [ru, rv] = [thickAt(at / end, RING.out), thickAt(at / end, RING.deep)];
      const q = (Math.abs(Math.cos(p)) ** 2.5 + Math.abs(Math.sin(p)) ** 2.5) ** -0.4;
      const out = new Vector3(
        Math.sin(side * at) * Math.cos(p) * rv,
        Math.cos(side * at) * Math.cos(p) * rv,
        Math.sin(p) * ru,
      ).normalize();
      const spot = onArm(side * at, Math.cos(p) * q * ru, Math.sin(p) * q * rv);
      const run = new Vector3(Math.cos(side * at), -Math.sin(side * at), 0);
      const g = new BoxGeometry(
        rng.range(1.2, 3),
        rng.range(0.8, 1.5),
        rng.range(2, 6.5),
      ).toNonIndexed();
      add(
        g.applyMatrix4(
          new Matrix4().makeBasis(out.clone().cross(run).normalize(), out, run).setPosition(spot),
        ),
        steel,
        KIND.coat,
      );
    }
  }
  hull(plates, works, bars, rng);
  mount(plates, rng);
  add(plates.done());
  add(works.done());
  add(bars.done(), steel, KIND.works);
  for (const g of lamps) add(g, lamp);
  // Machinery in the front of the body, under the edge of its roof, and a few housings along its sides.
  const face = new BufferGeometry();
  const y = RING.r + TUNING.bodyAt;
  const flat = [
    -44,
    y - 11,
    36,
    44,
    y - 11,
    36,
    44,
    y + 14,
    36,
    -44,
    y - 11,
    36,
    44,
    y + 14,
    36,
    -44,
    y + 14,
    36,
  ];
  face.setAttribute('position', new Float32BufferAttribute(flat, 3));
  ship.add(clutter(face, steel, rng, 460, 5));
  // What lies bare in the band along each side: machinery, and long pipes over it.
  const { band } = TUNING;
  const open: number[] = [];
  const inBand = (z: number, side: number, k: number, out: number) => {
    const [w, b] = sizeAt(z);
    return new Vector3(
      side * (w - band.deep + out),
      y + mix(band.above - 2, -b * band.below + 2, k),
      z,
    );
  };
  const pipes = new Faces(false);
  const [z0, z1] = [band.from - band.ends, band.to + band.ends];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const [za, zb] = [mix(z0, z1, i / 12), mix(z0, z1, (i + 1) / 12)];
      const q = [
        inBand(za, side, 0, 0),
        inBand(za, side, 1, 0),
        inBand(zb, side, 0, 0),
        inBand(zb, side, 1, 0),
      ];
      for (const n of side > 0 ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3])
        open.push(...q[n]!.toArray());
      strut(inBand(za, side, -0.05, 6), inBand(za, side, 1.05, 6), 1.1, pipes, 1.1);
    }
    for (let i = 0; i < 9; i++) {
      const [k, out, r] = [rng.range(0.05, 0.95), rng.range(2, 6), rng.range(0.4, 1.2)];
      const [from, to] = [rng.range(0, 0.3), rng.range(0.6, 1)];
      const at = (t: number) => inBand(mix(z0, z1, mix(from, to, t)), side, k, out);
      for (let n = 0; n < 8; n++) strut(at(n / 8), at((n + 1) / 8), r, pipes, rng.range(0.8, 1.2));
    }
  }
  const wall = new BufferGeometry();
  wall.setAttribute('position', new Float32BufferAttribute(open, 3));
  ship.add(clutter(wall, steel, rng, 1500, 4.2));
  add(pipes.done(), steel, KIND.works);
  return ship;
}
