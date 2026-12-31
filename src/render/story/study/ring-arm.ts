import { type BufferGeometry, Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { KIND } from './look';
import {
  beams,
  blocks,
  box,
  clad,
  folded,
  type Look,
  type Place,
  type Range,
  slab,
  vane,
} from './ring-kit';
import { Skin } from './shell';

/** The two arms of the enemy's ring: a dark core full of machinery, and angular armour in layers that leaves deep trenches open. */
export const RING = {
  r: 230,
  open: 0.52,
  /** Half as thick as an arm is at the top and at its end, outward and along z. */
  out: [27, 13],
  deep: [30, 14],
  /** The ball, and the mount round it. */
  ball: 16,
} as const;
export const END = Math.PI - RING.open;
const TUNING = {
  /** Half of an arm's section, as shares of its thickness: outward, and to the front. Its other half mirrors it. */
  section: [
    [1.0, 0.13],
    [0.95, 0.56],
    [0.58, 0.98],
    [0.12, 1.05],
    [-0.36, 1.0],
    [-0.76, 0.8],
    [-0.92, 0.42],
  ] as [number, number][],
  /** How deep the core lies under the armour, at the thick end. */
  core: 8.5,
  /** The stretch of each arm where armour gives way to its great organ: from and to, in radians from the top. */
  organ: { left: [0.84, 1.3], right: [1.2, 1.66] },
  /** Lower armour: how long a plate is, in radians, how high it stands, the joint. Upper armour: the same, and how much of it there is. */
  low: {
    long: [21, 44] as Range,
    head: [0.5, 0.5] as Range,
    tail: [-0.3, -0.3] as Range,
    bevel: 0.1,
    share: 1,
    over: 0,
  },
  high: {
    long: [23, 55] as Range,
    head: [2.0, 3.7] as Range,
    tail: [0.9, 1.6] as Range,
    bevel: 0.13,
    share: 0.8,
    over: 0.17,
  },
  /** Machinery: the least size of a block, and how high it may stand over the core. */
  works: { least: 1.7, high: [-7.6, -2.4] as Range },
  /** Beams across the trenches: how far apart, in radians. */
  beam: {
    every: [0.07, 0.2] as Range,
    thick: [0.003, 0.011] as Range,
    high: [-3.4, -0.9] as Range,
  },
  /** The lamps: how far apart in radians, half as long, half as wide, and their ring's radius. */
  lens: [0.0048, 0.3, 0.2, RING.r - 8],
  /** Vanes of the organ: how many, how thick in radians, how far each leans along the ring. */
  vanes: { many: 58, thick: 0.0011, lean: 0.05 },
} as const;
export const LENS = [...TUNING.lens] as [number, number, number, number];
export const ORGAN = TUNING.organ;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Half as thick as an arm is at a share of its length. */
const thickAt = (t: number, [top, end]: readonly [number, number]) =>
  mix(top, end, Math.min(1, Math.max(0, t)) ** 1.9);
const sizeAt = (a: number) => thickAt(a / END, RING.out) / RING.out[0];

/** A place on an arm: `a` from the top, positive toward +x, `u` outward from the middle of the arm, `v` along z. */
export const onArm = (a: number, u: number, v: number) =>
  new Vector3(Math.sin(a) * (RING.r + u), Math.cos(a) * (RING.r + u), v);

/** The whole section, once round: 14 corners. Faces: 0 crown, 1 shoulder, 2 front, 3 trench, 4 inner, 5 lip, 6 channel, and back again. */
const CORNERS = [
  ...TUNING.section,
  ...TUNING.section.map(([x, y]): [number, number] => [x, -y]).reverse(),
];
export const FACES = CORNERS.length;
/** An arm's surface: `a` from its top, `v` once round it, one for each face, and `h` above it. */
export const armOf = (side: number): Place =>
  folded(
    (a) => {
      const [ru, rv] = [thickAt(a / END, RING.out), thickAt(a / END, RING.deep)];
      return CORNERS.map(([x, y]): Range => [x * ru, y * rv]);
    },
    (a, x, y) => onArm(side * a, x, y),
    (a) => mix(0.55, 1, sizeAt(a) * 1.9 - 0.9),
  );
const mirrored = (v: number) => FACES - 1 - v;

/** Where nests of weapons lie: side, radians from the top, face and place on it (over 7: at the back), and how many there are. */
export const NESTS = [
  [-1, 0.3, 2.45, 4],
  [-1, 0.64, 1.5, 3],
  [-1, 1.52, 2.45, 5],
  [-1, 1.9, 1.5, 3],
  [-1, 0.5, 11.5, 4],
  [-1, 1.8, 11.5, 4],
  [1, 0.42, 2.45, 5],
  [1, 0.86, 1.5, 3],
  [1, 1.07, 2.45, 4],
  [1, 1.86, 2.45, 4],
  [1, 0.7, 11.5, 5],
  [1, 1.95, 11.5, 3],
] as [number, number, number, number][];

/** Plates along some faces of an arm. */
function armour(
  to: Skin,
  side: number,
  along: Range,
  wide: Range,
  isHigh: boolean,
  isBack: boolean,
  rng: Rng,
) {
  const surface = armOf(side);
  const arm: Place = isBack ? (a, v, h) => surface(a, mirrored(v), h) : surface;
  const { low, high, core } = TUNING;
  const isTaken = (a0: number, a1: number, v0: number, v1: number) =>
    NESTS.some(([s, a, v]) => {
      const own = isBack ? mirrored(v) : v;
      return s === side && a > a0 - 0.03 && a < a1 + 0.03 && own > v0 && own < v1;
    });
  clad(
    to,
    arm,
    along,
    wide,
    { ...(isHigh ? high : low), isHigh, deep: isHigh ? 0.6 : core, scale: RING.r, isTaken },
    rng,
  );
}

/** Machinery in a trench, and beams from one of its walls to the other. */
function trench(to: Skin, arm: Place, [a0, a1]: Range, wide: Range, rng: Rng) {
  const { works, core, beam } = TUNING;
  for (let a = a0; a < a1; a += 0.1)
    blocks(to, arm, [a, Math.min(a1, a + 0.1)], wide, {
      ...{ least: works.least, high: works.high, foot: -core - 0.2, rng },
    });
  beams(to, arm, [a0, a1], wide, { ...beam, rng });
}

/** A ribbon on which lamps shine: energy.frag.glsl reads from its colour how far across a place lies, and what it is. */
export function ribbon(
  place: Place,
  us: readonly number[],
  v: (u: number) => Range,
  h: number,
  what: number,
): BufferGeometry {
  const s = new Skin();
  s.facets(
    us.map((u) => {
      const [a, b] = v(u);
      return [place(u, a, h), place(u, b, h)];
    }),
    () => [0, 0],
    { lot: 0, kind: 0, tone: () => 1 },
    false,
  );
  const g = s.done();
  const [p, c] = [g.getAttribute('position'), g.getAttribute('color')];
  const at = new Vector3();
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i);
    const isFar = us.some((u) => place(u, v(u)[1], h).distanceToSquared(at) < 1e-6);
    c.setXYZ(i, isFar ? 1 : 0, what, 1);
  }
  return g;
}

/**
 * The organ: no part of it is like a thing we know. Black vanes of many lengths lean across a chasm, thicker together here and wider
 * apart there. Steps lead down to a crack that glows, and a few heavy ribs, not two alike, hold it open.
 */
function organ(to: Skin, side: number, [a0, a1]: Range, isBack: boolean, rng: Rng) {
  const surface = armOf(side);
  const arm: Place = isBack ? (a, v, h) => surface(a, mirrored(v), h) : surface;
  const { core, vanes } = TUNING;
  const [v0, v1] = [1.35, 3.98];
  blocks(to, arm, [a0, a1], [v0, v1], { least: 1.9, high: [-8, -5.4], foot: -core - 0.2, rng });
  // Steps along its upper edge, each further out and shorter.
  for (let i = 0; i < 4; i++) {
    const [s, e] = [a0 + rng.range(0, 0.05) * (i + 1), a1 - rng.range(0, 0.06) * (i + 1)];
    let a = s;
    while (a < e) {
      const b = Math.min(e, a + rng.range(0.03, 0.12));
      const v = v0 + i * 0.17;
      box(
        to,
        arm,
        [a, b - 0.0015],
        [v, v + 0.18 + rng.range(0, 0.1)],
        [-core, -0.6 - i * 1.7 - rng.float()],
        {
          ...{
            lot: rng.float(),
            kind: rng.float() < 0.5 ? KIND.works : KIND.coat,
            tone: rng.range(0.5, 0.9),
          },
        },
      );
      a = b;
    }
  }
  const crowd = (t: number) => t + 0.055 * Math.sin(t * 17) + 0.02 * Math.sin(t * 41);
  for (let i = 0; i < vanes.many; i++) {
    const a = mix(a0 + 0.02, a1 - 0.02 - vanes.lean, crowd((i + 0.5) / vanes.many));
    const long = 0.62 + 0.3 * Math.sin(i * 0.41) + 0.16 * (rng.float() - 0.5);
    const from = 1.98 + 0.12 * Math.sin(i * 0.9);
    const until = Math.min(3.85, from + 1.9 * long);
    vane(
      ...([
        to,
        arm,
        [
          [a, from],
          [a + vanes.lean * long, until],
        ],
        vanes.thick * rng.range(0.8, 1.7),
      ] as const),
      [-core, -2.6 + 1.5 * Math.sin(i * 0.23), -4.4 + 1.8 * Math.sin(i * 0.31 + 1)],
      {
        lot: rng.float(),
        kind: i % 9 === 4 ? KIND.tempered : KIND.graphite,
        tone: rng.range(0.8, 1.3),
      },
    );
  }
  // Heavy claws hold it open: they reach in from one edge or the other, and none of them meets another.
  for (const [k, from, until] of [
    [0.16, 1.2, 2.9],
    [0.38, 4.02, 2.75],
    [0.47, 1.2, 2.35],
    [0.71, 1.2, 3.2],
    [0.9, 4.02, 2.4],
  ] as const) {
    const a = mix(a0, a1, k);
    const w = rng.range(0.016, 0.03);
    const lean = rng.range(-0.05, 0.06);
    const on: Place = (t, x, h) => arm(a + lean * t * t + x, mix(from, until, t), h - 4.5 * t * t);
    const look: Look = { lot: rng.float(), kind: KIND.ceramic, tone: 0.85 };
    slab(to, on, {
      rows: [
        [0, -w, w],
        [0.34, -w * 0.9, w * 0.7],
        [0.42, -w * 0.5, w * 0.7],
        [0.8, -w * 0.35, w * 0.3],
        [1, -w * 0.05, w * 0.2],
      ],
      ...{ lift: [2.6, 0.4], deep: 6, bevel: 0.18, look },
    });
    slab(to, on, {
      rows: [
        [0.02, -w * 0.5, w * 0.3],
        [0.3, -w * 0.3, w * 0.3],
        [0.6, -w * 0.12, w * 0.12],
      ],
      ...{
        lift: [3.5, 1.8],
        deep: 0,
        bevel: 0.14,
        look: { ...look, lot: rng.float(), kind: KIND.coat },
      },
    });
  }
}

/** One arm, and the ribbons of its lamps. */
export function arm(to: Skin, side: number, lights: BufferGeometry[], rng: Rng) {
  const place = armOf(side);
  const { core, organ: bare } = TUNING;
  const [o0, o1] = side < 0 ? bare.left : bare.right;
  // The core is one closed body. Its skin is machinery.
  const long = 96;
  const inside = Array.from({ length: long + 1 }, (_, i) => (i / long) * END);
  const round = Array.from({ length: FACES + 1 }, (_, j) => j);
  to.facets(
    inside.map((a) => round.map((v) => place(a, v, -core))),
    (i, j) => [inside[i]! * RING.r, j * 13],
    { lot: 0.37, kind: KIND.works, tone: () => 0.75 },
    side > 0,
  );
  const stretches: Range[] = [
    [0, o0],
    [o1, END],
  ];
  for (const isBack of [false, true]) {
    const on: Place = isBack ? (a, v, h) => place(a, mirrored(v), h) : place;
    for (const s of stretches) {
      for (const isHigh of [false, true]) {
        armour(to, side, s, [0.0, 1], isHigh, isBack, rng);
        armour(to, side, s, [1.02, 3], isHigh, isBack, rng);
      }
      trench(to, on, s, [3.02, 3.98], rng);
    }
    armour(to, side, [o0, o1], [0, 1.2], false, isBack, rng);
    armour(to, side, [o0, o1], [0, 1.25], true, isBack, rng);
    organ(to, side, [o0, o1], isBack, rng);
    for (const isHigh of [false, true]) armour(to, side, [0, END], [4, 5.9], isHigh, isBack, rng);
    // Heavy frames where the armour ends.
    for (const a of [o0, o1])
      slab(to, on, {
        ...{
          rows: [
            [a - 0.014, 0.9, 4],
            [a + 0.012, 0.9, 4],
          ],
          folds: [1, 2, 3],
          lift: [2.8, 2.3],
        },
        ...{ deep: core, bevel: 0.2, look: { lot: rng.float(), kind: KIND.ceramic, tone: 0.95 } },
      });
    // Lamps low in the trench, and along the channel.
    const us = Array.from({ length: 220 }, (_, i) => mix(0.1, END - 0.03, i / 219));
    lights.push(ribbon(on, us, () => [3.8, 3.88], -1.6, 0));
    lights.push(ribbon(on, us, () => [6.09, 6.16], -2, 0));
  }
  trench(to, place, [0, END], [6.03, 6.97], rng);
  trench(to, place, [0, END], [12.98 + 0.05, 13.95], rng);
  // The blunt end: a lid cut at a slant, with a slot in it.
  const way = new Vector3(Math.cos(END) * side, -Math.sin(END), 0);
  const lid: Place = (u, v, h) => onArm(side * END, u, v).addScaledVector(way, h);
  for (const [s, e, tone] of [
    [-12.4, -1.5, 0.9],
    [1.8, 13, 1],
  ] as const)
    slab(to, lid, {
      rows: [
        [s, -8, 8],
        [s + 3, -12.5, 12.5],
        [e - 3, -13, 13],
        [e, -9, 9],
      ],
      ...{
        lift: [2.5, 3.6],
        deep: 3,
        bevel: 0.2,
        look: { lot: rng.float(), kind: KIND.ceramic, tone },
      },
    });
  blocks(to, lid, [-1.4, 1.7], [-12, 12], { least: 1.2, high: [-1, 1.4], foot: -3, rng });
}
