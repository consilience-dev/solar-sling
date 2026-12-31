import { type BufferGeometry, Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { KIND } from './look';
import { RING, ribbon } from './ring-arm';
import {
  beams,
  blocks,
  box,
  type Clad,
  clad,
  folded,
  type Look,
  type Place,
  prism,
  type Range,
  slab,
  vane,
} from './ring-kit';
import type { Skin } from './shell';

/** The enemy's long body over the arms, with a chasm in its back and two deep bays in its rear, and the stem that hangs from it. */
const TUNING = {
  /** From the front to the back: place, half width, how high and how deep. */
  body: [
    [50, 48, 27, 20],
    [22, 68, 35, 30],
    [-30, 69, 39, 48],
    [-90, 64, 40, 54],
    [-170, 54, 39, 42],
    [-260, 43, 36, 28],
    [-345, 32, 32, 15],
  ] as [number, number, number, number][],
  at: 28,
  /** The chasm in its back: from where to where, how wide it is against the body, and how deep. */
  hold: { from: -96, to: -332, ends: 34, wide: 0.5, deep: 26 },
  /** The trench along each side. */
  band: { from: 34, to: -312, ends: 14, above: 1, below: 0.42, deep: 9 },
  low: {
    long: [26, 58],
    head: [0.7, 0.7],
    tail: [-0.2, -0.2],
    deep: 5,
    bevel: 0.11,
    share: 1,
    over: 0,
  },
  high: {
    long: [30, 84],
    head: [2.2, 4.4],
    tail: [1.0, 1.8],
    deep: 0.8,
    bevel: 0.14,
    share: 0.82,
    over: 0.12,
  },
  core: 4,
  works: 2.0,
  /** The stem: half its width along x and along z, at its root, on its way, and at its foot. */
  stem: { x: [27, 5.4], z: [17, 4.8], flare: 2.6, cut: 0.3 },
  /** The bays in the rear: from where to where, across and up, and how deep. */
  bays: [
    [-26, -3.5, -7, 21],
    [4.5, 26, -5, 22],
  ] as [number, number, number, number][],
  bayDeep: 30,
} as const;
type Plates = Omit<Clad, 'isHigh' | 'scale'>;
const LOW = TUNING.low as unknown as Plates;
const HIGH = TUNING.high as unknown as Plates;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const MID = RING.r + TUNING.at;
const FRONT = TUNING.body[0]![0];
const BACK = TUNING.body.at(-1)![0];

/** The corners of its right half, from the middle of its back round to its belly. */
function cornersAt(z: number): Range[] {
  const { body, hold, band } = TUNING;
  let i = 0;
  while (i < body.length - 2 && z < body[i + 1]![0]) i++;
  const [p, q] = [body[i]!, body[i + 1]!];
  const k = clamp((z - p[0]) / (q[0] - p[0]));
  const [w, t, b] = [1, 2, 3].map((n) => mix(p[n]!, q[n]!, k)) as [number, number, number];
  const into = clamp(Math.min(hold.from - z, z - hold.to) / hold.ends);
  const inner = Math.max(0.5, w * hold.wide * into);
  const floor = t - hold.deep * clamp(into * 4);
  const sunk = 0.3 + band.deep * clamp(Math.min(band.from - z, z - band.to) / band.ends);
  return [
    [0, floor],
    [inner * 0.9, floor],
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
}
/** Its surface. Faces: 0 floor of the chasm, 1 its wall, 2 roof, 3 slope, 4 side, 5 to 7 the trench, 8 flank, 9 belly. */
export const bodyOf = (side: number): Place => {
  const on = folded(
    (z) => [...cornersAt(z)].reverse(),
    (z, x, y) => new Vector3(side * x, MID + y, z),
    () => 1,
    false,
  );
  return (z, v, h) => on(z, 10 - v, h);
};

/** Heavy claws that lean in over a chasm from both sides. None of them meets another. */
function claws(to: Skin, side: number, at: readonly (readonly [number, number])[], rng: Rng) {
  for (const [z, long] of at) {
    const x0 = cornersAt(z)[2]![0];
    const top = MID + cornersAt(z)[2]![1];
    const w = rng.range(3, 6);
    const lean = rng.range(-6, 6);
    const on: Place = (t, u, h) =>
      new Vector3(side * (x0 + 5 - t * long), top - 7 * t * t + h, z + u + lean * t * t);
    const look: Look = { lot: rng.float(), kind: KIND.ceramic, tone: rng.range(0.8, 1) };
    slab(to, on, {
      rows: [
        [0, -w, w],
        [0.34, -w * 0.9, w * 0.7],
        [0.42, -w * 0.5, w * 0.7],
        [0.8, -w * 0.35, w * 0.3],
        [1, -w * 0.08, w * 0.2],
      ],
      ...{ lift: [2.6, 0.4], deep: 5, bevel: 0.13, look },
    });
    slab(to, on, {
      rows: [
        [0.02, -w * 0.5, w * 0.3],
        [0.3, -w * 0.3, w * 0.3],
        [0.62, -w * 0.12, w * 0.12],
      ],
      ...{
        lift: [3.5, 1.7],
        deep: 0,
        bevel: 0.1,
        look: { ...look, lot: rng.float(), kind: KIND.coat },
      },
    });
  }
}

export function body(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const { hold, band, core, works } = TUNING;
  const steps = Array.from({ length: 41 }, (_, i) => mix(BACK, FRONT, i / 40));
  const [z0, z1] = [hold.to + hold.ends * 0.5, hold.from - hold.ends * 0.5];
  for (const side of [-1, 1]) {
    const on = bodyOf(side);
    const plates = (along: Range, wide: Range, isHigh: boolean) =>
      clad(to, on, along, wide, { ...(isHigh ? HIGH : LOW), isHigh, scale: 1, isTaken }, rng);
    const isTaken = (a: number, b: number, v0: number, v1: number) =>
      BODY_NESTS.some(([s, z, v]) => s === side && z > a - 8 && z < b + 8 && v > v0 && v < v1);
    // Under everything a closed body whose skin is machinery.
    const round = Array.from({ length: 11 }, (_, v) => v);
    to.facets(
      steps.map((z) => round.map((v) => on(z, v, v < 2 || (v > 4 && v < 9) ? -0.4 : -core))),
      (i, j) => [steps[i]!, j * 23],
      { lot: 0.61, kind: KIND.works, tone: () => 0.75 },
      side > 0,
    );
    const all: Range = [BACK + 0.5, FRONT - 0.5];
    for (const isHigh of [false, true]) {
      plates(all, [2.02, 2.98], isHigh);
      plates(all, isHigh ? [3.04, 3.5] : [3, 3.55], isHigh);
      plates(all, isHigh ? [3.84, 4.95] : [3.8, 5], isHigh);
      plates(all, [8.02, 8.98], isHigh);
      plates(all, [9.02, 9.97], isHigh);
    }
    // A long open seam on its slope, full of machinery, with bars across it.
    for (let z = BACK + 6; z < FRONT - 8; z += 24)
      blocks(to, on, [z, z + 23.6], [3.56, 3.79], {
        least: works,
        high: [-2.4, 1.6],
        foot: -core - 0.2,
        rng,
      });
    beams(to, on, [BACK + 6, FRONT - 6], [3.5, 3.84], {
      every: [15, 44],
      thick: [1, 3.4],
      high: [0.9, 1.8],
      rng,
    });
    // The trench along its side.
    const [b0, b1] = [band.to + band.ends * 0.6, band.from - band.ends * 0.6];
    for (let z = b0; z < b1; z += 24)
      blocks(to, on, [z, Math.min(b1, z + 24)], [6.04, 6.96], {
        least: works,
        high: [0.8, 7],
        foot: -0.6,
        rng,
      });
    beams(to, on, [b0, b1], [6.0, 7.0], {
      every: [13, 38],
      thick: [0.8, 3],
      high: [5.5, 8.4],
      rng,
    });
    const us = Array.from({ length: 60 }, (_, i) => mix(b0, b1, i / 59));
    lights.push(ribbon(on, us, () => [6.07, 6.11], 7.4, 0.12));
    // The chasm: steps down its wall.
    for (let i = 0; i < 4; i++) {
      let z = z0 + rng.range(0, 14);
      while (z < z1 - 6) {
        const e = Math.min(z1, z + rng.range(6, 26));
        const v = 1.08 + i * 0.21;
        box(
          to,
          on,
          [z, e - 0.4],
          [v, v + 0.17 + rng.range(0, 0.08)],
          [-1, 7 - i * 1.7 + rng.float() * 1.5],
          {
            ...{
              lot: rng.float(),
              kind: rng.float() < 0.6 ? KIND.works : KIND.coat,
              tone: rng.range(0.6, 1),
            },
          },
        );
        z = e;
      }
    }
    lights.push(
      ribbon(
        on,
        us.map((z) => mix(z0, z1, (z - b0) / (b1 - b0))),
        () => [1.02, 1.06],
        1.2,
        0.12,
      ),
    );
    claws(
      to,
      side,
      side < 0
        ? [
            [-128, 19],
            [-196, 25],
            [-262, 14],
            [-306, 12],
          ]
        : [
            [-150, 26],
            [-176, 13],
            [-238, 20],
            [-290, 16],
          ],
      rng,
    );
  }
  // On the floor of the chasm: machinery, and fields of black vanes that lean this way and that.
  const floor: Place = (z, x, h) => new Vector3(x, MID + cornersAt(z)[0]![1] + h, z);
  for (let z = z0; z < z1; z += 22) {
    const wide = cornersAt(z + 11)[1]![0];
    blocks(to, floor, [z, Math.min(z1, z + 21.6)], [-wide, wide], {
      least: works * 1.1,
      high: [0.5, 7],
      foot: -0.4,
      rng,
    });
  }
  for (const [from, many, lean, x, wide] of [
    [-322, 24, 13, -3, 9],
    [-262, 34, -16, 4, 14],
    [-186, 27, 12, -4, 16],
  ] as const)
    for (let i = 0; i < many; i++) {
      const z = from + i * 1.55 + 1.1 * Math.sin(i * 0.8);
      const w = wide * (0.7 + 0.3 * Math.sin(i * 0.37));
      vane(
        ...([
          to,
          floor,
          [
            [z, x - w],
            [z + lean, x + w * 0.9],
          ],
          rng.range(0.3, 0.6),
        ] as const),
        [0, 7 + 3 * Math.sin(i * 0.21), 5.5 + 3 * Math.sin(i * 0.29 + 1)],
        {
          lot: rng.float(),
          kind: i % 11 === 5 ? KIND.tempered : KIND.graphite,
          tone: rng.range(0.9, 1.4),
        },
      );
    }
  citadel(to, lights, rng);
  front(to, lights, rng);
  rear(to, lights, rng);
}

/** What commands it: low angular works in steps on its broadest place, with slits between the steps, and long blades beside them. */
function citadel(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const top = MID + 37;
  const on: Place = (z, x, h) => new Vector3(x, top + h, z);
  const step = (rows: readonly (readonly [number, number, number])[], high: Range, kind: number) =>
    slab(to, on, {
      rows,
      lift: high,
      deep: 4,
      bevel: 0.12,
      look: { lot: rng.float(), kind, tone: rng.range(0.85, 1.05) },
    });
  const works = (z: Range, x: Range, h: Range) => {
    box(to, on, z, x, [-4, h[0]], { lot: rng.float(), kind: KIND.works, tone: 0.8 });
    blocks(to, on, z, x, { least: 1.5, high: h, foot: h[0] - 0.2, rng });
  };
  works([-78, 14], [-25, 24], [2, 5]);
  step(
    [
      [-84, -19, 10],
      [-70, -29, 26],
      [-22, -31, 27],
      [-8, -22, 27],
      [6, -20, 18],
    ],
    [8.6, 6.4],
    KIND.ceramic,
  );
  works([-70, -8], [-19, 17], [8, 11.4]);
  step(
    [
      [-74, -8, 17],
      [-60, -21, 19],
      [-30, -22, 14],
      [-14, -9, 9],
    ],
    [15.4, 12.4],
    KIND.ceramic,
  );
  works([-62, -26], [-12, 9], [15, 17.6]);
  step(
    [
      [-65, -4, 9],
      [-54, -14, 10],
      [-36, -13, 5],
      [-28, -5, 1],
    ],
    [21.4, 18],
    KIND.coat,
  );
  for (const [x, z, long, high] of [
    [-16, -58, 30, 24],
    [11, -44, 21, 20],
    [21, -30, 34, 13],
  ] as const) {
    const fin: Place = (a, h, w) => new Vector3(x + w, top + h, z + a);
    slab(to, fin, {
      rows: [
        [-long * 0.5, 2, high * 0.7],
        [-long * 0.3, 2, high],
        [long * 0.16, 2, high * 0.86],
        [long * 0.5, 2, high * 0.3],
      ],
      ...{
        lift: [1.1, 1.1],
        deep: 1.1,
        bevel: 0.1,
        look: { lot: rng.float(), kind: KIND.coat, tone: 0.9 },
      },
    });
    slab(to, (a, h, w) => fin(a, h, -w), {
      rows: [
        [-long * 0.5, 2, high * 0.7],
        [-long * 0.3, 2, high],
        [long * 0.16, 2, high * 0.86],
        [long * 0.5, 2, high * 0.3],
      ].map(([a, b, c]) => [a!, b!, c!] as const),
      ...{
        lift: [1.1, 1.1],
        deep: 1.1,
        bevel: 0.1,
        look: { lot: rng.float(), kind: KIND.coat, tone: 0.9 },
      },
    });
  }
  const zs = Array.from({ length: 20 }, (_, i) => -72 + i * 4.2);
  for (const x of [-25.4, 24.2])
    lights.push(
      ribbon(
        (z, h, w) => new Vector3(x + Math.sign(x) * w, top + h, z),
        zs,
        () => [4.4, 5],
        0.4,
        0.12,
      ),
    );
}

/** The front: a low brow and a heavy jaw, and between them a slit full of machinery and small lamps. */
function front(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const face: Place = (x, y, h) => new Vector3(x, MID + y, FRONT + h);
  const back: Look = { lot: 0.4, kind: KIND.works, tone: 0.7 };
  box(to, face, [-46, 46], [-19, 17], [-16, -9], back);
  blocks(to, face, [-45, 45], [-5, 10], { least: 1.7, high: [-8.5, -2.5], foot: -9.2, rng });
  beams(to, face, [-42, 42], [-6, 11], {
    every: [7, 22],
    thick: [0.7, 2.2],
    high: [-3.5, -1],
    rng,
  });
  lights.push(
    ribbon(
      face,
      Array.from({ length: 40 }, (_, i) => -42 + i * 2.15),
      () => [-3.9, -3.3],
      -2.2,
      0,
    ),
  );
  const plate = (
    rows: readonly (readonly [number, number, number])[],
    lift: Range,
    kind: number,
    tone: number,
    bevel = 0.14,
  ) => slab(to, face, { rows, lift, deep: 9, bevel, look: { lot: rng.float(), kind, tone } });
  // The brow, in three plates of different width that lean out over the slit.
  plate(
    [
      [-46.5, 6, 11],
      [-31, 8.5, 26],
      [-18, 8.5, 26.4],
    ],
    [0.4, 3.6],
    KIND.ceramic,
    1,
  );
  plate(
    [
      [-17.4, 7, 26.4],
      [-14, 5.4, 26.4],
      [9, 5.4, 26.4],
      [12, 7.6, 26.4],
    ],
    [4.6, 3.4],
    KIND.ceramic,
    0.92,
  );
  plate(
    [
      [12.6, 8.8, 26.4],
      [31, 8.8, 26],
      [46.5, 6, 11],
    ],
    [3.4, 0.2],
    KIND.coat,
    1.1,
  );
  plate(
    [
      [-12, 12, 21],
      [-8, 10, 23],
      [4, 10, 23],
      [7, 13, 20],
    ],
    [6.2, 5],
    KIND.ceramic,
    1.1,
    0.1,
  );
  // The jaw.
  plate(
    [
      [-46.5, -13, -4],
      [-26, -19.4, -4.4],
      [-7, -19.4, -5.6],
    ],
    [0.2, 2.8],
    KIND.coat,
    1,
  );
  plate(
    [
      [-6.4, -19.4, -6.4],
      [16, -19.4, -6.4],
      [22, -19.4, -4.6],
    ],
    [4, 2.6],
    KIND.ceramic,
    1,
  );
  plate(
    [
      [22.6, -19.4, -4.4],
      [28, -19.2, -4.4],
      [46.5, -13, -4],
    ],
    [2.8, 0.2],
    KIND.ceramic,
    0.9,
  );
}

/** The rear: two deep bays, not alike, cut into it with stepped frames. Far inside something burns, behind slanted walls. */
function rear(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const { bays, bayDeep } = TUNING;
  const face: Place = (x, y, h) => new Vector3(x, MID + y, BACK - h);
  const [p, q] = [bays[0]!, bays[1]!];
  const solid = (x: Range, y: Range, tone = 0.7) =>
    box(to, face, x, y, [-bayDeep, 0], { lot: rng.float(), kind: KIND.works, tone });
  solid([-31.4, p[0]], [-9, 19]);
  solid([q[1], 31.4], [-9, 19]);
  solid([p[1], q[0]], [-14, 31]);
  solid([p[0], p[1]], [p[3], 31]);
  solid([q[0], q[1]], [q[3], 31]);
  solid([p[0], p[1]], [-14, p[2]]);
  solid([q[0], q[1]], [-14, q[2]]);
  for (const [n, [x0, x1, y0, y1]] of bays.entries()) {
    // The back wall, with what burns there, and machinery before it.
    box(to, face, [x0 - 1, x1 + 1], [y0 - 1, y1 + 1], [-bayDeep - 1, -bayDeep + 1], {
      lot: 0.2,
      kind: KIND.works,
      tone: 0.5,
    });
    const ys = Array.from({ length: 12 }, (_, i) => mix(y0 + 2, y1 - 2, i / 11));
    const turned: Place = (y, x, h) => face(x + 0.22 * (y - y0), y, h);
    for (const k of n ? [0.06, 0.36, 0.68] : [0.08, 0.4, 0.74])
      lights.push(
        ribbon(turned, ys, () => [mix(x0, x1, k), mix(x0, x1, k) + 5], -bayDeep + 1.4, 1),
      );
    blocks(to, face, [x0, x1], [y0, y0 + 5], { least: 1.5, high: [-20, -8], foot: -bayDeep, rng });
    blocks(to, face, [x0, x1], [y1 - 4, y1], { least: 1.5, high: [-22, -10], foot: -bayDeep, rng });
    // Slanted walls, each cut to another length.
    const many = 4;
    for (let i = 0; i < many; i++) {
      const x = mix(x0 + 1, x1 - 5, i / (many - 1));
      const lean = 4.5 - 2 * n;
      vane(
        ...([
          to,
          face,
          [
            [x, y0],
            [x + lean, y1],
          ],
          0.5 + 0.35 * ((i * 5) % 3),
        ] as const),
        [-bayDeep, -13 - 7 * Math.sin(i * 1.3 + n) ** 2, -11 - 8 * Math.sin(i * 0.9 + 2 * n) ** 2],
        { lot: rng.float(), kind: i % 4 === 1 ? KIND.coat : KIND.graphite, tone: 0.6 },
      );
    }
    // Collars at three depths, each narrower than the one before it, and beams that cross between them.
    for (const [d, w] of [
      [-4, 1.6],
      [-11, 3],
      [-19, 4.6],
    ] as const) {
      const look = (tone: number): Look => ({
        lot: rng.float(),
        kind: d === -11 ? KIND.coat : KIND.works,
        tone,
      });
      const h: Range = [d - 2.6, d];
      box(to, face, [x0, x0 + w * 0.8], [y0, y1], h, look(0.8), 0.06);
      box(to, face, [x1 - w, x1], [y0, y1], h, look(0.8), 0.06);
      box(to, face, [x0, x1], [y0, y0 + w * 0.7], h, look(0.7), 0.04);
      box(to, face, [x0, x1], [y1 - w * 0.9, y1], h, look(0.7), 0.04);
      for (let i = 0; i < 26; i++) {
        const y = mix(y0 + 1, y1 - 1.4, rng.float());
        const [a, b] =
          i % 2 ? [x0, x0 + w * 0.8 + rng.range(0.2, 1)] : [x1 - w - rng.range(0.2, 1), x1];
        box(
          to,
          face,
          [a, b],
          [y, y + rng.range(0.3, 1)],
          [d - 1.8, d + rng.range(0.1, 0.9)],
          look(rng.range(0.5, 1)),
        );
      }
    }
    const cross: Place = (x, y, h) => face(x, y + (n ? 0.2 : -0.14) * (x - x0), h);
    for (const [k, d, t] of n
      ? [
          [0.3, -7, 1.8],
          [0.62, -14, 1.2],
        ]
      : ([
          [0.46, -6, 1.3],
          [0.74, -13, 2.2],
          [0.86, -13, 0.8],
        ] as [number, number, number][]))
      box(
        to,
        cross,
        [x0, x1],
        [mix(y0, y1, k!), mix(y0, y1, k!) + t!],
        [d! - 2, d!],
        { lot: rng.float(), kind: KIND.coat, tone: 0.8 },
        0.02,
      );
    // Two frames, one in the other, of plates that differ on every side.
    const plate = (x: readonly (readonly [number, number, number])[], lift: Range, kind: number) =>
      slab(to, face, {
        rows: x,
        lift,
        deep: 1,
        bevel: 0.13,
        look: { lot: rng.float(), kind, tone: rng.range(0.85, 1.1) },
      });
    const s = n ? 1 : -1;
    plate(
      [
        [x0 - 1.4, y1 - 0.6, y1 + 7],
        [x0 + 4, y1 - 1.8, y1 + 8.6],
        [x1 - 6, y1 - 1.8, y1 + 8.6],
        [x1 + 0.6, y1 - 0.4, y1 + 6],
      ],
      s < 0 ? [3, 7] : [7.5, 3],
      KIND.ceramic,
    );
    plate(
      [
        [x0 - 0.4, y0 - 6, y0 + 0.8],
        [mix(x0, x1, 0.6), y0 - 7, y0 + 1.6],
        [x1 + 0.4, y0 - 6, y0 + 0.4],
      ],
      [3.4, 2.2],
      KIND.coat,
    );
    const side: Place = (y, x, h) => face(x, y, h);
    const [o0, o1] = s < 0 ? [-31.8, x0 + 1.2] : [x1 - 1.2, 31.8];
    slab(to, side, {
      rows: [
        [-9.5, o0, o1],
        [2, o0 - (s < 0 ? 0.8 : 0), o1 + (s > 0 ? 0.8 : 0)],
        [14, o0, o1],
        [20.5, s < 0 ? o0 + 1.5 : o0, s < 0 ? o1 : o1 - 1.5],
      ],
      ...{
        lift: [2.4, 6],
        deep: 1,
        bevel: 0.13,
        look: { lot: rng.float(), kind: KIND.ceramic, tone: 0.95 },
      },
    });
  }
  const keel: Place = (y, x, h) => face(x, y, h);
  const post = (
    rows: readonly (readonly [number, number, number])[],
    lift: Range,
    kind: number,
    deep = 1,
  ) => slab(to, keel, { rows, lift, deep, bevel: 0.13, look: { lot: rng.float(), kind, tone: 1 } });
  const [l, r] = [p[1], q[0]];
  post(
    [
      [-13.6, l + 1, r - 1],
      [-8, l - 0.6, r + 0.4],
      [3, l + 0.8, r - 1.6],
      [7, l + 2, r - 2],
    ],
    [2.6, 7],
    KIND.ceramic,
  );
  post(
    [
      [8.6, l + 2.4, r - 1.6],
      [12, l + 0.4, r - 1],
      [24, l - 0.6, r + 0.8],
      [31, l + 1.4, r - 1],
    ],
    [8.6, 4],
    KIND.ceramic,
  );
  post(
    [
      [13, l + 2.2, r - 2.4],
      [16, l + 1.4, r - 1.8],
      [23, l + 1.2, r - 3],
    ],
    [9.6, 7.6],
    KIND.coat,
    -5,
  );
  blocks(to, face, [l + 1, r - 1], [5, 11], { least: 1, high: [2, 6], foot: 0, rng });
  // Darker plates over the frames, that break their straight lines.
  for (const [x0, x1, y0, y1, h] of [
    [-22, -11, 22, 29.4, 8.2],
    [-29, -24, 16, 26, 7],
    [13, 24, 23.4, 31.4, 7.6],
    [-20, -13, -15.4, -7.6, 5],
    [9, 21, -13.4, -4.6, 5.2],
  ] as const) {
    const c = (x1 - x0) * 0.2;
    slab(to, face, {
      rows: [
        [x0, y0 + 2.4, y1 - 1],
        [x0 + c, y0, y1],
        [x1 - c * 1.6, y0, y1 - 0.6],
        [x1, y0 + 1, y1 - 3],
      ],
      ...{
        lift: [h, h - 1.2],
        deep: -1,
        bevel: 0.12,
        look: { lot: rng.float(), kind: KIND.coat, tone: 1 },
      },
    });
  }
  // What clamps the frames: heavy locks, each of another size, and thin lines between them.
  for (let i = 0; i < 46; i++) {
    const isUp = i % 2 === 0;
    const x = rng.range(-29, 28);
    if (x > l - 1 && x < r) continue;
    const y = isUp ? 28.6 + rng.float() * 1.6 : -13.6 + rng.float() * 1.6;
    box(
      to,
      face,
      [x, x + rng.range(0.6, 2.6)],
      [y, y + rng.range(0.8, 2)],
      [0, rng.range(3, 7.4)],
      {
        ...{ lot: rng.float(), kind: i % 5 ? KIND.works : KIND.titanium, tone: rng.range(0.6, 1) },
      },
    );
  }
}

/** The stem: wide where it leaves the body, narrow at the ball. Armour in layers on its four sides, and open lines of energy in its corners. */
export function stem(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const { x, z, flare, cut } = TUNING.stem;
  const [foot, top] = [RING.ball + 14, RING.r + 2];
  const at = (y: number, [a, b]: readonly [number, number]) =>
    mix(b, a, clamp((y - foot) / (top - foot)) ** flare);
  const on = folded(
    (y) => {
      const [w, d] = [at(y, x), at(y, z)];
      const c = Math.min(w, d) * cut;
      // Faces: 0 front, 1 corner, 2 right, 3 corner, and so on round.
      return [
        [-w + c, d],
        [w - c, d],
        [w, d - c],
        [w, -d + c],
        [w - c, -d],
        [-w + c, -d],
        [-w, -d + c],
        [-w, d - c],
      ];
    },
    (y, a, b) => new Vector3(a, y, b),
    (y) => mix(0.42, 1, clamp((y - foot) / 90)),
  );
  // Corners run the other way round than those of an arm.
  const out: Place = (y, v, h) => on(y, v, -h);
  const ys = Array.from({ length: 25 }, (_, i) => mix(foot - 2, top, i / 24));
  to.facets(
    ys.map((y) => Array.from({ length: 9 }, (_, v) => out(y, v, -1.6))),
    (i, j) => [ys[i]!, j * 7],
    { lot: 0.23, kind: KIND.works, tone: () => 0.8 },
    false,
  );
  for (const f of [0, 2, 4, 6]) {
    const plates = (wide: Range, isHigh: boolean, along: Range) =>
      clad(
        to,
        out,
        along,
        wide,
        {
          ...(isHigh ? HIGH : LOW),
          ...(isHigh
            ? { long: [20, 46], head: [1.6, 3.2], share: 0.86, over: 0.05, deep: 0.6 }
            : { long: [18, 36], deep: 1.8 }),
          isHigh,
          scale: 1,
        },
        rng,
      );
    // One side is split by an open seam, the next is whole.
    if (f % 4 === 0) {
      plates([f + 0.02, f + 0.4], false, [foot, top]);
      plates([f + 0.56, f + 0.98], false, [foot, top]);
      plates([f + 0.02, f + 0.4], true, [foot + 4, top]);
      plates([f + 0.58, f + 0.98], true, [foot + 10, top]);
      for (let y = foot + 2; y < top - 8; y += 14)
        blocks(to, out, [y, y + 13.6], [f + 0.41, f + 0.55], {
          least: 0.9,
          high: [-1.2, 1],
          foot: -1.8,
          rng,
        });
    } else {
      plates([f + 0.03, f + 0.97], false, [foot, top]);
      plates([f + 0.06, f + 0.94], true, [foot + 2, top]);
    }
    for (let y = foot + 1; y < top - 8; y += 18)
      blocks(to, out, [y, y + 17.5], [f + 1.08, f + 1.92], {
        least: 1.1,
        high: [-1.4, 0.2],
        foot: -1.8,
        rng,
      });
    beams(to, out, [foot + 2, top], [f + 0.96, f + 2.04], {
      every: [7, 19],
      thick: [0.5, 1.6],
      high: [0.2, 1.1],
      rng,
    });
    lights.push(ribbon(out, ys.slice(1), () => [f + 1.4, f + 1.6], 0.35, 0.5));
  }
  joint(to, rng);
}

/** Where the ball hangs: two collars that turn in one another, with teeth between them, and lines that bridge the gap. */
function joint(to: Skin, rng: Rng) {
  const at = new Vector3(0, RING.ball + 16.5, 0);
  const down = new Vector3(0, -1, 0);
  const metal: Look = { lot: 0.61, kind: KIND.titanium, tone: 0.6 };
  prism(
    to,
    [
      [-2, 6.6],
      [0, 7.6],
      [1.6, 7.6],
      [1.9, 7.2],
      [1.9, 0.02],
    ],
    at,
    down,
    { lot: 0.3, kind: KIND.ceramic, tone: 0.95 },
    { sides: 10, uneven: 0.04 },
  );
  prism(
    to,
    [
      [1.9, 6.1],
      [3.4, 6.1],
    ],
    at,
    down,
    { ...metal, kind: KIND.works },
    { sides: 20 },
  );
  prism(
    to,
    [
      [3.4, 6],
      [3.4, 7.9],
      [3.8, 8.3],
      [5.4, 8.3],
      [6.2, 7.4],
      [6.2, 5],
      [5.2, 4.6],
      [5.2, 2.4],
      [6.6, 2],
      [6.6, 0.02],
    ],
    at,
    down,
    { lot: 0.8, kind: KIND.coat, tone: 1 },
    { sides: 9, turn: 0.4, uneven: 0.05 },
  );
  // The neck that carries it: it goes down between the splinters to the frame under them, and three heavy arms brace it.
  const neck = [
    [6, 3.4],
    [7.6, 3.4],
    [8, 2.7],
    [10, 2.7],
    [10.3, 3.5],
    [12.2, 4.2],
    [13.6, 4.2],
  ] as Range[];
  prism(to, neck, at, down, { ...metal, kind: KIND.coat, tone: 0.9 }, { sides: 8, turn: 0.3 });
  for (const [a, w] of [
    [0.5, 1.5],
    [2.4, 1.1],
    [4.3, 1.8],
  ] as Range[]) {
    const on: Place = (u, v, h) =>
      new Vector3(Math.cos(a) * h - Math.sin(a) * v, at.y - u, Math.sin(a) * h + Math.cos(a) * v);
    const bent: Place = (u, v, h) => on(u, v, h + 4.2 + 2.2 * Math.sin((u - 4) * 0.36));
    slab(to, bent, {
      rows: [
        [4, -w, w * 0.8],
        [6.6, -w * 0.8, w * 0.8],
        [9.4, -w * 0.5, w * 0.6],
        [12.8, -w * 0.9, w],
      ],
      ...{
        lift: [1.6, 1.4],
        deep: 0.6,
        bevel: 0.1,
        look: { lot: a * 0.2, kind: KIND.ceramic, tone: 0.95 },
      },
    });
    box(to, bent, [6, 11.4], [-w * 0.2, w * 0.2], [1, 1.9], { ...metal, lot: a * 0.1 });
  }
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const on: Place = (u, v, h) =>
      new Vector3(Math.cos(a) * h - Math.sin(a) * v, at.y - u, Math.sin(a) * h + Math.cos(a) * v);
    box(to, on, [2, 3.3], [-0.36, 0.36], [6, i % 4 ? 6.7 : 7.2], { ...metal, lot: i * 0.07 });
    if (i % 5 === 1)
      box(to, on, [-1, 5], [-0.3, 0.3], [6, 8.5 + rng.float()], { ...metal, tone: 0.8 });
  }
}

/** Nests of weapons on the body: side, place along it, face and place on it, and how many. */
export const BODY_NESTS = [
  [-1, 2, 3.5, 4],
  [1, -14, 3.5, 5],
  [-1, -152, 4.5, 4],
  [1, -206, 3.5, 3],
  [1, -120, 8.5, 4],
  [-1, -90, 8.5, 5],
] as [number, number, number, number][];
