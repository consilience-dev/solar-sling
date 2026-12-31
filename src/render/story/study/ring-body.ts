import { type BufferGeometry, Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { KIND } from './look';
import { RING, ribbon } from './ring-arm';
import { beams, blocks, box, folded, type Look, type Place, type Range, vane } from './ring-kit';
import { sheet, sweep } from './ring-sheet';
import type { Skin } from './shell';

/** The enemy's long body over the arms: long sheets of armour, a slit of machinery round it, two deep bays in its rear, and its stem. */
const TUNING = {
  /** From the front to the back: place, half width, how high and how deep. It flows from one to the next. */
  body: [
    [64, 36, 15, 11],
    [52, 52, 24, 19],
    [22, 67, 34, 31],
    [-30, 70, 39, 46],
    [-90, 65, 40, 50],
    [-170, 55, 38, 42],
    [-260, 44, 35, 29],
    [-345, 32, 32, 16],
  ] as [number, number, number, number][],
  at: 28,
  /** The chasm in its back, a long slit with pointed ends: from where to where, how wide it is against the body, and how deep. */
  hold: { from: -104, to: -292, wide: 0.34, deep: 24 },
  /** The slit along each side, which runs on round the front: where it ends, how high it is there and at most, and how deep. */
  band: { to: -326, ends: 26, above: 1, thin: 0.13, wide: 0.36, deep: 9 },
  /** Armour over the slit, and under it: how far apart its lips are, and how long each takes to cross it. */
  upper: { every: [66, 104] as Range, slant: 210, base: 1.2 },
  lower: { every: [70, 110] as Range, slant: 190, base: 1.1 },
  core: 4,
  works: 2.0,
  /** The stem: half its width along x and along z, at its root and at its foot. */
  stem: { x: [29, 5.6], z: [18, 5], flare: 2.7, cut: 0.34 },
  clad: { every: [44, 68] as Range, slant: 84, base: 1.0, lip: 0.8 },
  /** The bays in the rear: half as wide as the post between them at its waist and at its ends, their outer side, and from where to where up. */
  bays: { waist: 2.6, ends: 5.4, out: 25.5, up: [-8, 21] as Range },
  /** The frame round them: how far it stands out, over what distance, and how deep the bays are. */
  frame: { out: 7.5, over: 10, lip: 2.6, sinks: 2.2 },
  bayDeep: 46,
} as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const MID = RING.r + TUNING.at;
const FRONT = TUNING.body[0]![0];
const BACK = TUNING.body.at(-1)![0];

/** Its half width, height and depth at a place: a curve through all the sections. */
function sizeAt(z: number): [number, number, number] {
  const { body } = TUNING;
  let i = 0;
  while (i < body.length - 2 && z < body[i + 1]![0]) i++;
  const [p, q] = [body[i]!, body[i + 1]!];
  const [o, r] = [body[Math.max(0, i - 1)]!, body[Math.min(body.length - 1, i + 2)]!];
  const long = q[0] - p[0];
  const t = clamp((z - p[0]) / long);
  return [1, 2, 3].map((n) => {
    const m0 = ((q[n]! - o[n]!) / (q[0] - o[0])) * long;
    const m1 = ((r[n]! - p[n]!) / (r[0] - p[0])) * long;
    const [t2, t3] = [t * t, t * t * t];
    return (
      (2 * t3 - 3 * t2 + 1) * p[n]! +
      (t3 - 2 * t2 + t) * m0 +
      (3 * t2 - 2 * t3) * q[n]! +
      (t3 - t2) * m1
    );
  }) as [number, number, number];
}
/** The corners of its right half, from the middle of its back round to its belly. */
function cornersAt(z: number): Range[] {
  const { hold, band } = TUNING;
  const [w, t, b] = sizeAt(z);
  const k = clamp((z - hold.to) / (hold.from - hold.to));
  const into = Math.sin(Math.PI * k) ** 0.8;
  const inner = Math.max(0.05, w * hold.wide * into);
  const floor = t - 0.05 - hold.deep * clamp(into * 2.2);
  const ends = clamp((z - band.to) / band.ends);
  const sunk = 0.3 + band.deep * ends;
  const far1 = clamp((z - band.to) / (FRONT - band.to));
  const below = mix(band.thin, band.wide, Math.sin(Math.PI * far1 ** 1.2) ** 1.5);
  return [
    [0, floor],
    [inner * 0.9, floor],
    [inner, t],
    [w * 0.6, t * 0.97],
    [w, t * 0.5],
    [w, band.above],
    [w - sunk, band.above - sunk * 0.1],
    [w - sunk, -b * below],
    [w * 0.99, -b * below - 0.5],
    [w * 0.6, -b * 0.94],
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

/** Its belly in one piece: from the right flank (8) over the keel (10) to the left one (12). */
const under: Place = (z, v, h) => (v <= 10 ? bodyOf(1)(z, v, h) : bodyOf(-1)(z, 20 - v, h));

export function body(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const { hold, band, core, works, upper, lower } = TUNING;
  const steps = Array.from({ length: 61 }, (_, i) => mix(BACK, FRONT, i / 60));
  const [z0, z1] = [hold.to + 14, hold.from - 14];
  const all: Range = [BACK, FRONT];
  sweep(
    to,
    under,
    { along: all, wide: [8, 12], ...lower, deep: core, scale: 1, isBack: true },
    rng,
  );
  for (const side of [-1, 1]) {
    const on = bodyOf(side);
    // Under everything a closed body whose skin is machinery.
    const round = Array.from({ length: 11 }, (_, v) => v);
    to.facets(
      steps.map((z) => round.map((v) => on(z, v, v < 2 || (v > 4 && v < 9) ? -0.4 : -core))),
      (i, j) => [steps[i]!, j * 23],
      { lot: 0.61, kind: KIND.works, tone: () => 0.75 },
      side > 0,
    );
    // Over it: from the edge of the chasm down to the slit.
    sweep(
      to,
      on,
      { along: all, wide: [2, 5], ...upper, deep: core, scale: 1, isBack: side < 0 },
      rng,
    );
    // The slit along its side.
    const [b0, b1] = [band.to + band.ends * 0.6, FRONT - 1];
    for (let z = b0; z < b1; z += 24)
      blocks(to, on, [z, Math.min(b1, z + 24)], [6.03, 6.97], {
        ...{ least: works, high: [0.8, 6.4], foot: -0.6, rng },
      });
    beams(to, on, [b0, b1], [6.0, 7.0], {
      ...{ every: [22, 60], thick: [0.8, 2.6], high: [4.5, 7], rng },
    });
    const us = Array.from({ length: 80 }, (_, i) => mix(b0, b1, i / 79));
    lights.push(ribbon(on, us, () => [6.2, 6.27], 7, 0.12));
    // The chasm: steps down its wall.
    for (let i = 0; i < 4; i++) {
      let z = z0 + 8 + rng.range(0, 14);
      while (z < z1 - 14) {
        const e = Math.min(z1 - 8, z + rng.range(8, 30));
        const v = 1.08 + i * 0.21;
        const kind = rng.float() < 0.6 ? KIND.works : KIND.coat;
        const look: Look = { lot: rng.float(), kind, tone: rng.range(0.6, 1) };
        box(to, on, [z, e - 0.4], [v, v + 0.19], [-1, 5 - i * 1.3 + rng.float() * 1.2], look);
        z = e;
      }
    }
    lights.push(
      ribbon(
        on,
        us.map((_, i) => mix(z0 + 12, z1 - 12, i / 79)),
        () => [1.02, 1.06],
        1.2,
        0.12,
      ),
    );
  }
  // On the floor of the chasm: machinery, and fields of black vanes that lean this way and that.
  const floor: Place = (z, x, h) => new Vector3(x, MID + cornersAt(z)[0]![1] + h, z);
  for (let z = z0; z < z1; z += 22) {
    const wide = Math.min(cornersAt(z)[1]![0], cornersAt(Math.min(z1, z + 21.6))[1]![0]);
    blocks(to, floor, [z, Math.min(z1, z + 21.6)], [-wide, wide], {
      ...{ least: works * 1.1, high: [0.5, 6], foot: -0.4, rng },
    });
  }
  for (const [from, many, lean, x, wide] of [
    [-262, 26, 13, -1, 8],
    [-196, 30, -14, 2, 12],
  ] as const)
    for (let i = 0; i < many; i++) {
      const z = from + i * 1.55 + 1.1 * Math.sin(i * 0.8);
      const w = wide * (0.7 + 0.3 * Math.sin(i * 0.37));
      const look: Look = { lot: rng.float(), kind: KIND.graphite, tone: rng.range(0.9, 1.4) };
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
        look,
      );
    }
  blade(to, lights, rng);
  front(to, lights, rng);
  rear(to, lights, rng);
}

/** What commands it: one long low blade on its broadest place, with a sharp crest, over a dark slit with lamps in it. */
function blade(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const roof = (z: number) => MID + sizeAt(z)[1];
  for (const [z0, z1, wide, high, up] of [[-92, 24, 17, 6.5, 0.6]] as const) {
    // It is widest a third of the way from its front, and pointed at both ends.
    const lens = (z: number) => {
      const t = clamp((z - z0) / (z1 - z0));
      return Math.sin(Math.PI * t ** 1.35) ** 1.1;
    };
    const flat = roof(-40);
    for (const side of [-1, 1]) {
      const on: Place = (z, v, h) => {
        const k = lens(z);
        return new Vector3(side * v * wide, flat + up + high * k * (1 - v) + h, z);
      };
      sheet(to, on, {
        ...{
          along: [z0, z1],
          low: () => 0,
          top: (z) => Math.max(0.02, lens(z)),
          scale: 1,
          step: 3,
        },
        ...{ high: () => 0, deep: () => 1.6, swell: 0.02 },
        look: { lot: rng.float(), kind: KIND.ceramic, tone: 1 },
      });
      const zs = Array.from({ length: 24 }, (_, i) => mix(z0 + 10, z1 - 10, i / 23));
      const wall = (z: number, y: number) => new Vector3(side * wide * lens(z) * 0.86, flat + y, z);
      to.grid(
        zs.map((z) => [wall(z, up - 6), wall(z, up - 0.6)]),
        (i, j) => [zs[i]!, j * 5],
        { lot: 0.3, kind: KIND.works, tone: 0.8 },
        new Vector3(side, 0, 0),
      );
      if (up < 4)
        lights.push(
          ribbon(
            (z, y, h) => wall(z, y).add(new Vector3(side * h, 0, 0)),
            zs,
            () => [up - 1.5, up - 0.9],
            0.3,
            0.12,
          ),
        );
    }
  }
}

/** The front: the slit runs on round it, under a long brow and over a heavy jaw. */
function front(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const [w, t, b] = sizeAt(FRONT).map((n) => n + 1.4) as [number, number, number];
  const { band } = TUNING;
  const slit = -b * band.thin;
  const face: Place = (x, y, h) => new Vector3(x, MID + y, FRONT + h);
  box(to, face, [-w + 2, w - 2], [-b + 1, t - 1], [-16, -8], {
    lot: 0.4,
    kind: KIND.works,
    tone: 0.7,
  });
  blocks(to, face, [-w + 1, w - 1], [slit - 2, 3], {
    least: 1.5,
    high: [-7.5, -2.5],
    foot: -8.2,
    rng,
  });
  const xs = Array.from({ length: 40 }, (_, i) => mix(-w + 3, w - 3, i / 39));
  lights.push(ribbon(face, xs, () => [-0.9, -0.3], -2.2, 0));
  // Each is one sheet from side to side, bent where the hull behind it is.
  const across = (isTop: boolean) => {
    const y = (x: number) => {
      const a = Math.abs(x) / w;
      return isTop
        ? a < 0.6
          ? mix(t, t * 0.97, a / 0.6)
          : mix(t * 0.97, t * 0.5, (a - 0.6) / 0.4)
        : a < 0.6
          ? mix(-b, -b * 0.94, a / 0.6)
          : mix(-b * 0.94, slit - 0.5, (a - 0.6) / 0.4);
    };
    const inner = isTop ? band.above : slit - 0.5;
    const n = 48;
    const x = Array.from({ length: n + 1 }, (_, i) => mix(-w, w, i / n));
    const lay = (rows: (x: number) => [number, number][], tone: number, way: Vector3) =>
      to.grid(
        x.map((k) => rows(k).map(([v, h]) => face(k, v, h))),
        (i, j) => [x[i]!, j * 3],
        { lot: isTop ? 0.31 : 0.62, kind: KIND.ceramic, tone },
        way,
      );
    // It bulges ahead, most in its middle, and folds in over the slit.
    const far1 = (k: number) => (isTop ? 9 : 6) * Math.sqrt(Math.max(0, 1 - (k / w) ** 2));
    const mid = (k: number) => mix(inner, y(k), 0.32);
    lay(
      (k) =>
        [0, 0.3, 0.6, 0.85, 1].map((q) => [
          mix(y(k), mid(k), q),
          -0.8 + (far1(k) + 1.9) * Math.sin((q * Math.PI) / 2),
        ]),
      1,
      new Vector3(0, isTop ? 0.5 : -0.5, 1),
    );
    lay(
      (k) => [
        [mid(k), 1.1 + far1(k)],
        [inner, far1(k) * 0.75],
      ],
      0.8,
      new Vector3(0, isTop ? -0.5 : 0.5, 1),
    );
    lay(
      (k) => [
        [inner, far1(k) * 0.75],
        [inner, -9],
      ],
      0.25,
      new Vector3(0, isTop ? -1 : 1, 0),
    );
  };
  across(true);
  across(false);
}

/** The rear: one frame of armour flows round two deep bays, and narrows to a waist between them. Inside, step after step leads down to a glow. */
function rear(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const { bays, bayDeep, frame } = TUNING;
  const face: Place = (x, y, h) => new Vector3(x, MID + y, BACK - h);
  const [w, t, b] = sizeAt(BACK).map((n) => n + 2.7) as [number, number, number];
  // How far a place is from the outside of the hull: there the frame begins, and further in it stands out.
  const rim: Range[] = [
    [0, t],
    [w * 0.6, t * 0.97],
    [w, t * 0.5],
    [w, -b * 0.13],
    [w * 0.6, -b * 0.94],
    [0, -b],
  ];
  const inFrom = (x: number, y: number) =>
    Math.min(
      ...rim.slice(1).map(([x1, y1], i) => {
        const [x0, y0] = rim[i]!;
        const l = (x1 - x0) ** 2 + (y1 - y0) ** 2;
        const k = clamp(((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / l);
        return Math.hypot(x - mix(x0, x1, k), y - mix(y0, y1, k));
      }),
    );
  const out = (x: number, y: number) => {
    const k = clamp(inFrom(x, y) / frame.over);
    return -1.6 + frame.out * Math.sin((k * Math.PI) / 2);
  };
  const [y0, y1] = bays.up;
  const waist = (y: number) =>
    mix(bays.waist, bays.ends, Math.abs(((y - y0) / (y1 - y0)) * 2 - 1) ** 2);
  const c = 3;
  // The mouth of a bay, corner by corner, beside the corners of the hull it flows from.
  const mouth: Range[] = [
    [waist(y1), y1],
    [bays.out - c, y1],
    [bays.out, y1 - c],
    [bays.out, y0 + c],
    [bays.out - c, y0],
    [waist(y0), y0],
  ];
  for (const side of [-1, 1]) {
    const lot = rng.float();
    const put = (x: number, y: number, h: number) => face(side * x, y, h);
    for (let i = 0; i < 6; i++) {
      const isPost = i === 5;
      const n = 14;
      const outer = (k: number): Range =>
        isPost
          ? [0, mix(-b, t, k)]
          : [mix(rim[i]![0], rim[i + 1]![0], k), mix(rim[i]![1], rim[i + 1]![1], k)];
      const inner = (k: number): Range => {
        if (!isPost)
          return [mix(mouth[i]![0], mouth[i + 1]![0], k), mix(mouth[i]![1], mouth[i + 1]![1], k)];
        const y = mix(y0, y1, k);
        return [waist(y), y];
      };
      const ks = Array.from({ length: n + 1 }, (_, j) => j / n);
      const lay = (
        rows: (k: number) => Vector3[],
        tone: number,
        way: Vector3,
        kind: number = KIND.ceramic,
      ) =>
        to.grid(
          ks.map(rows),
          (a, j) => [ks[a]! * 30 + i * 31, j * 3],
          { lot: (lot + i * 0.03) % 1, kind, tone },
          way,
        );
      const at = (k: number, q: number): Range => {
        const [[ax, ay], [bx, by]] = [outer(k), inner(k)];
        return [mix(ax, bx, q), mix(ay, by, q)];
      };
      const edge = 0.8;
      const back = new Vector3(0, 0, -1);
      lay(
        (k) =>
          Array.from({ length: 9 }, (_, j) => {
            const [x, y] = at(k, (j / 8) * edge);
            return put(x, y, out(x, y));
          }),
        1,
        back,
      );
      const lip = (k: number) => {
        const [x, y] = at(k, edge);
        return out(x, y);
      };
      lay(
        (k) => {
          const [[x, y], [u, v]] = [at(k, edge), at(k, 1)];
          return [put(x, y, lip(k)), put(u, v, lip(k) - frame.sinks)];
        },
        0.8,
        back,
      );
      const m = inner(0.5);
      const way = new Vector3(side * (15 - m[0]), 6 - m[1], 0);
      lay(
        (k) => {
          const [x, y] = inner(k);
          return [put(x, y, lip(k) - frame.sinks), put(x, y, -6), put(x, y, -bayDeep)];
        },
        0.3,
        way,
        KIND.coat,
      );
    }
    // Thin dark joints where its parts meet, and one across its brow.
    const joint = (from: Range, until: Range) => {
      const n = 12;
      const [dx, dy] = [until[0] - from[0], until[1] - from[1]];
      const l = Math.hypot(dx, dy) / 0.16;
      to.grid(
        Array.from({ length: n + 1 }, (_, j) => {
          const [x, y] = [mix(from[0], until[0], j / n), mix(from[1], until[1], j / n)];
          return [-1, 1].map((e) => put(x - (dy / l) * e, y + (dx / l) * e, out(x, y) + 0.06));
        }),
        (i, j) => [i, j],
        { lot, kind: KIND.coat, tone: 0.06 },
        new Vector3(0, 0, -1),
      );
    };
    const near = (i: number, q: number): Range => [
      mix(rim[i]![0], mouth[i]![0], q),
      mix(rim[i]![1], mouth[i]![1], q),
    ];
    for (const i of [0, 2, 3, 5]) joint(rim[i]!, near(i, 0.8));
    joint(near(1, 0.45), near(2, 0.45));
    joint(near(0, 0.5), near(1, 0.2));
    joint(near(5, 0.4), near(4, 0.55));
    // Step after step, each narrower than the one before it. Their upper sides are plain, and machinery fills the walls between them.
    const [x0, x1] = [bays.ends - 2.8, bays.out];
    const many = 6;
    for (let i = 0; i < many; i++) {
      const d = -3 - i * 6.6;
      const k = (i + 1) / many;
      const [a, e, l, h] = [mix(x0, 9.5, k), mix(x1, 20.5, k), mix(y0, 0, k), mix(y1, 8, k)];
      const plain: Look = { lot: lot + i * 0.1, kind: KIND.coat, tone: mix(0.8, 0.4, k) };
      const box1 = (x: Range, y: Range, z: Range, look: Look) =>
        box(to, face, side > 0 ? x : [-x[1], -x[0]], y, z, look, 0.01);
      box1([a - 3, e + 3], [h - 1.1, h + 4], [d - 1.6, d], plain);
      box1([a - 3, e + 3], [l - 4, l + 0.9], [d - 1.6, d], plain);
      box1([a - 5, a + 0.7], [l, h], [d - 1.4, d - 0.3], { ...plain, tone: 0.6 });
      box1([e - 0.7, e + 5], [l, h], [d - 1.4, d - 0.3], { ...plain, tone: 0.6 });
      for (const [p, q] of [
        [a - 1.5, a + 1.6],
        [e - 1.6, e + 1.5],
      ] as const)
        for (let j = 0; j < 16; j++) {
          const y = mix(l + 1, h - 2, rng.float());
          box1(
            [p + rng.float(), q - rng.float()],
            [y, y + rng.range(0.4, 1.8)],
            [d - 5.4, d - rng.range(0.2, 2.6)],
            {
              lot: rng.float(),
              kind: j % 5 ? KIND.works : KIND.titanium,
              tone: rng.range(0.22, 0.5),
            },
          );
        }
      const wall: Place = (y, x, z) => put(x, y, z);
      const ys = [l + 1, h - 1];
      if (i % 2 === 0) lights.push(ribbon(wall, ys, () => [e - 0.95, e - 0.75], d + 0.1, 0));
    }
    box(to, face, side > 0 ? [8, 22] : [-22, -8], [-2, 11], [-bayDeep, -bayDeep + 1], {
      lot: 0.2,
      kind: KIND.works,
      tone: 0.6,
    });
    const row: Place = (x, y, z) => put(x, y, z);
    for (const y of [1.4, 3.6, 5.8])
      lights.push(ribbon(row, [11, 13, 15, 17, 19], () => [y, y + 0.7], -bayDeep + 1.6, 1));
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
  // Two of its corners are open from top to bottom, and energy runs in them. Between them it is one long flowing surface.
  const { clad } = TUNING;
  for (const f of [1, 5]) {
    sweep(
      to,
      out,
      { along: [foot, top], wide: [f + 1, f + 4], ...clad, deep: 1.8, scale: 1, isBack: f > 1 },
      rng,
    );
    for (let y = foot + 1; y < top - 8; y += 18)
      blocks(to, out, [y, y + 17.5], [f + 0.04, f + 0.96], {
        ...{ least: 1.1, high: [-1.4, 0.1], foot: -1.8, rng },
      });
    beams(to, out, [foot + 2, top], [f, f + 1], {
      ...{ every: [16, 34], thick: [0.6, 1.6], high: [0.3, 0.8], rng },
    });
    lights.push(ribbon(out, ys.slice(1), () => [f + 0.42, f + 0.58], 0.35, 0.5));
  }
  joint(to, rng);
}

/** Where the ball hangs: two smooth collars that turn in one another, with teeth in the gap between them, and a neck. */
function joint(to: Skin, rng: Rng) {
  const at = new Vector3(0, RING.ball + 16.5, 0);
  const down = new Vector3(0, -1, 0);
  const turn = (line: Range[], lot: number, kind: number, tone: number) => {
    // Every bend in its line is an edge.
    for (let i = 0; i + 1 < line.length; i++)
      to.turned([line[i]!, line[i + 1]!], at, down, { lot, kind, tone }, { sides: 48 });
  };
  turn(
    [
      [-3, 6],
      [-0.4, 7.6],
      [1.6, 7.6],
      [1.9, 7.2],
    ],
    0.3,
    KIND.ceramic,
    1,
  );
  turn(
    [
      [1.9, 5.9],
      [3.4, 5.9],
    ],
    0.6,
    KIND.works,
    0.7,
  );
  turn(
    [
      [3.4, 7.2],
      [3.7, 7.7],
      [5, 7.7],
      [6.6, 5],
      [8.6, 4.2],
      [11, 4.4],
      [13.6, 6],
    ],
    0.5,
    KIND.titanium,
    0.95,
  );
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const on: Place = (u, v, h) =>
      new Vector3(Math.cos(a) * h - Math.sin(a) * v, at.y - u, Math.sin(a) * h + Math.cos(a) * v);
    const look: Look = { lot: rng.float(), kind: KIND.titanium, tone: 0.6 };
    box(to, on, [2, 3.3], [-0.3, 0.3], [5.6, i % 4 ? 6.4 : 6.9], look);
  }
}

/** Nests of weapons on the body: side, place along it, face and place on it, and how many. */
export const BODY_NESTS = [
  [-1, -40, 6.62, 4],
  [1, -62, 6.62, 4],
  [-1, -150, 6.62, 3],
  [1, -186, 6.62, 3],
] as [number, number, number, number][];
