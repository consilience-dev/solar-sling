import {
  type BufferGeometry,
  Color,
  Group,
  type InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { Rng } from '@/contracts/core-api';
import { derive, makeRng } from '@/core/prng';
import { plating, type Sheen } from './hull';
import { KIND } from './look';
import {
  gun,
  type Look,
  louvres,
  machinery,
  type Place,
  plainTube,
  type Range,
  tile,
  tube,
} from './ring-kit';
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
  /** Dark alloys; see KIND in look.ts. */
  base: ['#373633', '#5d5c59', '#a8a49c', '#403f3d', '#17181a', '#6a5a4a'],
  sheen: [0.39, 0.46, 0.85, 0.8] as Sheen,
  scale: 7,
  /** Its paint is the alloy of skin.glsl. The numbers are the size of its largest hatches. */
  rows: [21, 10] as [number, number],
  /** Corners round an arm, how far apart its rings of corners stand, in radians, how square it is, and how flat its inner edge. */
  arm: { around: 60, step: 0.018, square: 2.5, flat: 0.86 },
  /** The stretch of each arm where the armour is left off: from and to, in radians from the top. */
  bare: { left: [0.82, 1.36], right: [1.22, 1.7] },
  /**
   * The armour of the arms: where its lanes meet, round the arm; how long a plate is, in radians; how high it stands at its head and
   * its tail, how deep the joints are, how wide, and how wide the two that are open tracks; how far and how often a joint steps aside.
   */
  armour: {
    lanes: [-2.8, -2.16, -1.12, 0.06, 1.12, 2.16, 2.8],
    ...{
      long: 0.4,
      lift: [1.75, 0.75] as Range,
      deep: 1.3,
      bevel: 0.5,
      gap: 0.42,
      track: 1.5,
      lit: 1.05,
    },
    step: { by: 0.05, long: 0.03 },
    /** How many of the plates are louvres instead, and how many are open machinery. */
    ...{ vents: 0.07, open: 0.08 },
  },
  /** The channel along the inner edge: half its width as a share of the arm, how deep it is, how far apart its lamps are, and their housings. */
  slot: { wide: 0.3, deep: 4.4, step: 0.054, half: [4.6, 3.1], lens: [2.5, 0.72] },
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
  /** The open band along each side of the body. */
  band: { from: -34, to: -300, ends: 16, above: -2, below: 0.52, deep: 9 },
  /** The plates of the body: how long, and what they do as those of the arms. */
  plates: { long: 72, lift: [1.6, 0.6] as Range, deep: 1.4, bevel: 0.5, gap: 0.4 },
  /** The stem: how thick at its top and its end, how high its plates stand, and how much of each corner stays open for the conduits. */
  stem: { r: [9.4, 5.6], square: 4.5, plate: 1.5, open: 0.2, parts: 4 },
  /** Where guns stand: on the arms (side, radians from the top, round the arm), and on the body (side, along, which face, across). */
  guns: {
    arms: [
      [-1, 0.42, 1.62],
      [-1, 0.66, -1.62],
      [-1, 1.62, 0.6],
      [-1, 1.95, 1.62],
      [-1, 2.3, -1.62],
      [-1, 1.8, -1.62],
      [1, 0.5, 1.62],
      [1, 0.95, 0.6],
      [1, 1.0, -1.62],
      [1, 1.95, 1.62],
      [1, 2.25, 0.6],
      [1, 2.1, -1.62],
    ] as [number, number, number][],
    body: [
      [-1, -8, 3, 0.5],
      [1, -8, 3, 0.5],
      [-1, -196, 3, 0.5],
      [1, -196, 3, 0.5],
      [-1, -70, 9, 0.45],
      [1, -70, 9, 0.45],
      [-1, -215, 9, 0.4],
      [1, -215, 9, 0.4],
    ] as [number, number, number, number][],
    /** How fast they turn, how far, and how long each looks one way. */
    turn: { far: 1.1, each: 5.5, moves: 0.3 },
  },
  lamp: [7.5, 3.0, 0.62] as [number, number, number],
} as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
/** Half as thick as an arm is at a share of its length. */
const thickAt = (t: number, [top, end]: readonly [number, number]) =>
  mix(top, end, Math.max(0, t) ** 1.9);

/** A place on an arm: `a` from the top, positive toward +x, `u` outward from the middle of the arm, `v` along z. */
const onArm = (a: number, u: number, v: number) =>
  new Vector3(Math.sin(a) * (RING.r + u), Math.cos(a) * (RING.r + u), v);

/** Its lamps, for the shader that draws them: how far apart in radians, half as long and wide, the ring's radius; and their colour. */
export const RING_LIGHT = {
  lens: [TUNING.slot.step, ...TUNING.slot.lens, RING.r - 23] as [number, number, number, number],
  color: TUNING.lamp,
};
const END = Math.PI - RING.open;
const LIPS = Math.asin(TUNING.slot.wide);

/** The surface of an arm: `a` from its top, `p` round it (0 outward, half pi to the front), `h` above it. */
const armOf =
  (side: number): Place =>
  (a, p, h) => {
    const { square, flat } = TUNING.arm;
    const [ru, rv] = [thickAt(a / END, RING.out) + h, thickAt(a / END, RING.deep) + h];
    const [c, s] = [Math.cos(p), Math.sin(p)];
    const k = (Math.abs(c) ** square + Math.abs(s) ** square) ** (-1 / square);
    return onArm(side * a, Math.max(c * k, -flat) * ru, s * k * rv);
  };
/** The bed of the channel along the inner edge: `v` across it, `h` toward the middle of the ring. */
const slotOf =
  (side: number): Place =>
  (a, v, h) =>
    onArm(side * a, -TUNING.arm.flat * thickAt(a / END, RING.out) + TUNING.slot.deep - h, v);

/** Where two lanes of armour meet: a line that steps aside now and then, at a slant. */
function laneAt(j: number, a: number): number {
  const { lanes, step } = TUNING.armour;
  const p = lanes[j]!;
  if (j === 0 || j === lanes.length - 1) return p;
  const x = a / 0.52 + j * 0.37;
  const f = x - Math.floor(x);
  const up = clamp((f - 0.3) / step.long) - clamp((f - 0.8) / step.long);
  return p + step.by * (up - 0.5) * (j % 2 ? 1 : -1);
}
const isGunOn = (side: number, a0: number, a1: number, p0: number, p1: number) =>
  TUNING.guns.arms.some(
    ([s, a, p]) => s === side && a > a0 - 0.03 && a < a1 + 0.03 && p > p0 && p < p1,
  );

/** One stretch of an arm: a dark body, and plates of armour over it. */
function clad(to: Skin, side: number, [a0, a1]: Range, rng: Rng) {
  const arm = armOf(side);
  const { lanes, long, lift, deep, bevel, gap, track, lit, vents, open } = TUNING.armour;
  tile(to, arm, [a0 - 0.004, a1 + 0.004], [-Math.PI + LIPS, Math.PI - LIPS], {
    ...{
      lift: [-1.1, -1.1],
      deep: 7,
      bevel: 0.4,
      cuts: [Math.max(2, Math.round((a1 - a0) / 0.02)), 60],
    },
    look: { lot: rng.float(), kind: KIND.works, tone: 0.34 },
  });
  for (let j = 0; j + 1 < lanes.length; j++) {
    const isLip = j === 0 || j === lanes.length - 2;
    const many = Math.max(1, Math.round((a1 - a0) / (isLip ? long * 0.6 : long)));
    const cuts = Array.from({ length: many + 1 }, (_, i) =>
      i === 0 || i === many
        ? mix(a0, a1, i / many)
        : mix(a0, a1, (i + rng.range(-0.24, 0.24)) / many),
    );
    for (let i = 0; i < many; i++) {
      const [u0, u1] = [cuts[i]! + gap / RING.r, cuts[i + 1]! - gap / RING.r];
      const wide = (a: number): Range => {
        const r = (thickAt(a / END, RING.out) + thickAt(a / END, RING.deep)) / 2;
        const g = (k: number) => (k === 2 || k === 4 ? track : k === 1 || k === 5 ? lit : gap) / r;
        return [laneAt(j, a) + g(j), laneAt(j + 1, a) - g(j + 1)];
      };
      const look: Look = {
        lot: rng.float(),
        kind: rng.float() < 0.3 ? KIND.coat : KIND.ceramic,
        tone: rng.range(0.86, 1.08),
      };
      const [v0, v1] = wide((u0 + u1) / 2);
      const dice = isLip || isGunOn(side, u0, u1, v0, v1) ? 1 : rng.float();
      const cutsOf: [number, number] = [Math.max(2, Math.round((u1 - u0) / 0.012)), 12];
      if (dice < vents + open) {
        // The plate is cut open in its middle: louvres, or what it covers.
        const [m0, m1] = [mix(u0, u1, 0.3), mix(u0, u1, 0.72)];
        const inner = 0.02;
        for (const part of [
          [u0, m0],
          [m1, u1],
        ] as Range[])
          tile(to, arm, part, wide, {
            lift: lift,
            deep,
            bevel,
            cuts: [Math.ceil(cutsOf[0] / 2), 12],
            look,
          });
        const [e0, e1] = [v0 + inner, v1 - inner];
        const rim = 0.07;
        for (const part of [
          [e0, e0 + rim],
          [e1 - rim, e1],
        ] as Range[])
          tile(to, arm, [m0 + 0.002, m1 - 0.002], part, {
            lift: [1.1, 1.1],
            deep,
            bevel: 0.3,
            cuts: [6, 2],
            look,
          });
        const in1: Range = [e0 + rim + 0.01, e1 - rim - 0.01];
        if (dice < vents)
          louvres(to, arm, [m0 + 0.002, m1 - 0.002], in1, 11, 0.9, {
            ...look,
            kind: KIND.titanium,
            tone: 0.5,
          });
        else
          machinery(to, arm, [m0 + 0.002, m1 - 0.002], in1, { least: 3.2, high: [-0.6, 0.7], rng });
      } else tile(to, arm, [u0, u1], wide, { lift, deep, bevel, cuts: cutsOf, look });
    }
  }
  // In the two open tracks: a rail, and blocks that hold it.
  for (const j of [2, 4]) {
    const steps = Math.max(3, Math.round((a1 - a0) / 0.02));
    tube(
      to,
      Array.from({ length: steps + 1 }, (_, i) => {
        const a = mix(a0, a1, i / steps);
        return arm(a, laneAt(j, a), -0.5);
      }),
      ...([0.42, { lot: 0.3, kind: KIND.titanium, tone: 0.5 }] as const),
    );
    for (let a = a0 + 0.03; a < a1 - 0.02; a += 0.06)
      tile(to, arm, [a, a + 0.012], (u) => [laneAt(j, u) - 0.04, laneAt(j, u) + 0.04], {
        ...{
          lift: [0.3, 0.3],
          deep: 1,
          bevel: 0.16,
          look: { lot: 0.5, kind: KIND.coat, tone: 0.9 },
        },
      });
  }
}

/** The channel: a dark bed, two pipes, and lamps deep in their housings. The strip that shines lies under all of them. */
function channel(to: Skin, side: number, lights: BufferGeometry[], rng: Rng) {
  const bed = slotOf(side);
  const { step, deep, half, lens } = TUNING.slot;
  const wide = (a: number) => thickAt(a / END, RING.deep) * Math.sin(LIPS) * 1.28;
  const long = Math.round(END / TUNING.arm.step);
  tile(to, bed, [0, END - 0.004], (a) => [-wide(a), wide(a)], {
    ...{
      lift: [0, 0],
      deep: 1,
      bevel: 0.05,
      cuts: [long, 4],
      look: { lot: 0.4, kind: KIND.works, tone: 0.3 },
    },
  });
  for (const s of [-1, 1]) {
    // Its walls, and a pipe along each.
    const wall: Place = (a, v, h) => bed(a, s * (wide(a) - 0.05 - h), v);
    tile(to, wall, [0, END - 0.004], [-0.4, deep + 0.4], {
      ...{
        lift: [0, 0],
        deep: 0.4,
        bevel: 0.05,
        cuts: [long, 1],
        look: { lot: 0.2, kind: KIND.works, tone: 0.4 },
      },
    });
    tube(
      to,
      Array.from({ length: long + 1 }, (_, i) =>
        bed((i / long) * (END - 0.01), s * wide((i / long) * END) * 0.8, 0.9),
      ),
      ...([0.55, { lot: 0.6, kind: KIND.titanium, tone: 0.55 }] as const),
    );
  }
  const strip = new Skin();
  tile(strip, bed, [0.05, END - 0.03], [-lens[1] * 1.5, lens[1] * 1.5], {
    ...{
      lift: [0.7, 0.7],
      deep: 0,
      bevel: 0.01,
      cuts: [long, 1],
      look: { lot: 0, kind: 0, tone: 1 },
    },
  });
  const g = strip.done();
  g.deleteAttribute('aPlate');
  g.deleteAttribute('color');
  lights.push(g);
  // The same lamps show in the joints beside the channel, so that one sees them from the front and from behind.
  const arm = armOf(side);
  const { bare } = TUNING;
  const [b0, b1] = side < 0 ? bare.left : bare.right;
  for (const j of [1, 5])
    for (const [u0, u1] of [
      [0.12, b0 - 0.01],
      [b1 + 0.01, END - 0.02],
    ] as Range[]) {
      const seam = new Skin();
      const half1 = (a: number) => (TUNING.armour.lit * 0.62) / thickAt(a / END, RING.deep);
      tile(seam, arm, [u0, u1], (a) => [laneAt(j, a) - half1(a), laneAt(j, a) + half1(a)], {
        ...{
          lift: [0.15, 0.15],
          deep: 0,
          bevel: 0.01,
          cuts: [Math.round((u1 - u0) / 0.01), 1],
          look: { lot: 0, kind: 0, tone: 1 },
        },
      });
      const g1 = seam.done();
      g1.deleteAttribute('aPlate');
      g1.deleteAttribute('color');
      lights.push(g1);
    }
  for (let n = 1; (n + 1) * step < END - 0.03; n++) {
    const a = (n + 0.5) * step;
    const k = 0.6 + 0.4 * (wide(a) / wide(0));
    const [hu, hv] = [half[0] / RING.r, half[1] * k];
    const [lu, lv] = [lens[0] / RING.r, lens[1]];
    const frame = (o: Range, i: Range, h: number, look: Look, bevel: number) => {
      // Four plates round an opening, one step down for each frame.
      for (const s of [-1, 1]) {
        const u: Range = s < 0 ? [a - o[0], a - i[0]] : [a + i[0], a + o[0]];
        const v: Range = s < 0 ? [-o[1], -i[1]] : [i[1], o[1]];
        tile(to, bed, u, [-o[1], o[1]], { lift: [h, h], deep: 0, bevel, look });
        tile(to, bed, [a - i[0], a + i[0]], v, { lift: [h, h], deep: 0, bevel, look });
      }
    };
    const lot = rng.float();
    frame([hu, hv], [lu * 1.5, lv * 2], 3.5, { lot, kind: KIND.ceramic, tone: 0.95 }, 0.35);
    frame(
      [lu * 1.52, lv * 2.05],
      [lu * 1.16, lv * 1.3],
      2.1,
      { lot: 1 - lot, kind: KIND.titanium, tone: 0.55 },
      0.18,
    );
    // Between two housings: ribs, and a clamp for the pipes.
    for (const s of [-1, 0, 1])
      tile(
        to,
        bed,
        [a + step / 2 - 0.0016 + s * 0.0058, a + step / 2 + 0.0016 + s * 0.0058],
        [-hv * 0.9, hv * 0.9],
        {
          ...{
            lift: [s ? 1.5 : 2.1, s ? 1.5 : 2.1],
            deep: 0,
            bevel: 0.12,
            look: { lot: 0.8, kind: KIND.titanium, tone: 0.45 },
          },
        },
      );
  }
}

/** Where the armour is left off: a core, solid rails, a stack of cooling fins, and machinery without a gap on both sides of it. */
function heart(to: Skin, side: number, [a0, a1]: Range, rng: Rng) {
  const arm = armOf(side);
  const all: Range = [-Math.PI + LIPS, Math.PI - LIPS];
  const [m0, m1] = [mix(a0, a1, 0.28), mix(a0, a1, 0.72)];
  const hoop = (u: Range, lift: number, look: Look, deep = 6, bevel = 0.35) =>
    tile(to, arm, u, all, { lift: [lift, lift], deep, bevel, cuts: [1, 56], look });
  tile(to, arm, [a0 - 0.01, a1 + 0.01], all, {
    ...{
      lift: [-8, -8],
      deep: 10,
      bevel: 0.2,
      cuts: [24, 40],
      look: { lot: 0.7, kind: KIND.works, tone: 0.3 },
    },
  });
  // Collars where the armour ends: one thick, one thin and lower.
  const alloy: Look = { lot: 0.37, kind: KIND.ceramic, tone: 0.9 };
  const bright: Look = { lot: 0.61, kind: KIND.titanium, tone: 0.6 };
  hoop([a0, a0 + 0.018], 1.9, alloy, 9);
  hoop([a1 - 0.018, a1], 1.9, alloy, 9);
  hoop([a0 + 0.021, a0 + 0.03], 0, bright, 9, 0.25);
  hoop([a1 - 0.03, a1 - 0.021], 0, bright, 9, 0.25);
  hoop([m0 - 0.012, m0], 0.6, alloy, 8);
  hoop([m1, m1 + 0.012], 0.6, alloy, 8);
  // The fins: thin, close, all the way round.
  const many = Math.round(((m1 - m0) * RING.r) / 2.1);
  for (let i = 0; i < many; i++) {
    const [u0, u1] = [mix(m0, m1, (i + 0.32) / many), mix(m0, m1, (i + 0.68) / many)];
    hoop(
      [u0, u1],
      i % 6 === 5 ? -0.3 : -1.1,
      { lot: 0.44, kind: KIND.titanium, tone: i % 6 === 5 ? 0.5 : 0.8 },
      7.5,
      0.16,
    );
  }
  // Four rails tie the two ends together.
  for (const p of [-2.1, -0.72, 0.72, 2.1]) {
    tile(to, arm, [a0 + 0.01, a1 - 0.01], [p - 0.1, p + 0.1], {
      ...{ lift: [1.3, 1.3], deep: 7, bevel: 0.45, cuts: [30, 2], look: alloy },
    });
    tile(to, arm, [m0 - 0.02, m1 + 0.02], [p - 0.045, p + 0.045], {
      ...{ lift: [1.8, 1.8], deep: 0, bevel: 0.2, cuts: [20, 1], look: bright },
    });
  }
  for (const [u0, u1] of [
    [a0 + 0.034, m0 - 0.014],
    [m1 + 0.014, a1 - 0.034],
  ] as Range[]) {
    for (const [p, q] of [
      [all[0], -2.22],
      [-1.98, -0.84],
      [-0.6, 0.6],
      [0.84, 1.98],
      [2.22, all[1]],
    ] as Range[]) {
      machinery(to, arm, [u0, u1], [p + 0.02, q - 0.02], { least: 3.4, high: [-7, -1.6], rng });
      if (q - p < 0.8) continue;
      for (let i = 0; i < 3; i++) {
        // Coolant lines in clamps, side by side.
        const at = mix(p, q, 0.3 + 0.08 * i + 0.24 * (side > 0 ? 1 : 0));
        tube(
          to,
          Array.from({ length: 9 }, (_, n) => arm(mix(u0, u1, n / 8), at, -1.5)),
          0.62,
          { ...bright, tone: 0.75 },
        );
      }
      for (const k of [0.2, 0.55, 0.85])
        tile(
          to,
          arm,
          [mix(u0, u1, k), mix(u0, u1, k) + 0.008],
          [mix(p, q, 0.26), mix(p, q, 0.26) + 0.5],
          {
            ...{ lift: [-0.4, -0.4], deep: 6, bevel: 0.2, cuts: [1, 6], look: alloy },
          },
        );
    }
  }
}

/** The corners of the body's right half at a place, from the middle of its back round to its belly. */
function cornersAt(z: number): [number, number][] {
  const { body, hold, band } = TUNING;
  let i = 0;
  while (i < body.length - 2 && z < body[i + 1]![0]) i++;
  const [p, q] = [body[i]!, body[i + 1]!];
  const k = clamp((z - p[0]) / (q[0] - p[0]));
  const [w, t, b] = [1, 2, 3].map((n) => mix(p[n]!, q[n]!, k)) as [number, number, number];
  const into = clamp(Math.min(hold.from - z, z - hold.to) / hold.ends);
  const inner = Math.max(0.02, w * hold.wide * into);
  const floor = t - hold.deep * clamp(into * 6);
  const sunk = 0.3 + band.deep * clamp(Math.min(band.from - z, z - band.to) / band.ends);
  return [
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
}
const BODY_Y = RING.r + TUNING.bodyAt;
/** One face of the body: along it, across it from 0 to 1, and above it. */
const faceOf =
  (side: number, n: number): Place =>
  (z, v, h) => {
    const c = cornersAt(z);
    const [a, b] = [c[n]!, c[n + 1]!];
    const l = Math.max(1e-6, Math.hypot(b[0] - a[0], b[1] - a[1]));
    const [ox, oy] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    return new Vector3(
      side * (mix(a[0], b[0], v) + ox * h),
      BODY_Y + mix(a[1], b[1], v) + oy * h,
      z,
    );
  };

/** The long body: a dark hull, armour over it, louvres, open machinery in its sides and its hold, and a rear with two vents. */
function hull(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const { body, hold, band, plates } = TUNING;
  const [front, back] = [body[0]![0], body.at(-1)![0]];
  const { long, lift, deep, bevel, gap } = plates;
  const bright: Look = { lot: 0.61, kind: KIND.titanium, tone: 0.6 };
  for (const side of [-1, 1]) {
    // The dark hull under the plates.
    const many = 48;
    const rows = Array.from({ length: many + 1 }, (_, i) => {
      const z = mix(front, back, i / many);
      return cornersAt(z).map(
        ([x, y]) => new Vector3(side * x * 0.985, BODY_Y + 6 + (y - 6) * 0.985, z),
      );
    });
    // Each corner is hard: every face is a strip of its own.
    for (let n = 0; n < 10; n++)
      to.grid(
        rows.map((r) => (side > 0 ? [r[n]!, r[n + 1]!] : [r[n + 1]!, r[n]!])),
        (i, j) => [(i / many) * (front - back), j * 9],
        { lot: 0.1 * n, kind: KIND.works, tone: 0.34 },
        faceOf(side, n)(-150, 0.5, 1).sub(faceOf(side, n)(-150, 0.5, 0)),
      );
    // The armour. Faces: 2 roof, 3 slope, 4 side, 8 flank, 9 belly.
    for (const [n, parts] of [
      [2, 1],
      [3, 1],
      [4, 1],
      [8, 1],
      [9, 2],
    ] as const) {
      const face = faceOf(side, n);
      const count = Math.round((front - back) / (long * (n === 4 ? 1.25 : 1)));
      const at = Array.from({ length: count + 1 }, (_, i) =>
        i === 0 || i === count
          ? mix(front, back, i / count)
          : mix(front, back, (i + rng.range(-0.22, 0.22)) / count),
      );
      for (let i = 0; i < count; i++)
        for (let k = 0; k < parts; k++) {
          const [z0, z1] = [at[i]! - gap, at[i + 1]! + gap];
          const wide = face((z0 + z1) / 2, 0, 0).distanceTo(face((z0 + z1) / 2, 1, 0));
          const g = Math.min(0.2, (gap * 1.6) / wide);
          const v: Range = [k / parts + g, (k + 1) / parts - (n === 9 && k === parts - 1 ? 0 : g)];
          const look: Look = {
            lot: rng.float(),
            kind: rng.float() < 0.35 ? KIND.coat : KIND.ceramic,
            tone: rng.range(0.86, 1.08),
          };
          const cuts: [number, number] = [8, 2];
          const isVent =
            (n === 3 && (i === 2 || i === 4)) ||
            (n === 8 && i === 3) ||
            (n === 9 && i === 4 && k === 0);
          const isOpen =
            (n === 2 && i === 1) || (n === 8 && i === 1) || (n === 9 && i === 2 && k === 1);
          if (!isVent && !isOpen) {
            tile(to, face, [z0, z1], v, { lift, deep, bevel, cuts, look });
            continue;
          }
          const [m0, m1] = [mix(z0, z1, 0.26), mix(z0, z1, 0.76)];
          tile(to, face, [z0, m0], v, { lift, deep, bevel, cuts, look });
          tile(to, face, [m1, z1], v, { lift, deep, bevel, cuts, look });
          const [e0, e1] = [mix(v[0], v[1], 0.2), mix(v[0], v[1], 0.8)];
          tile(to, face, [m0 - 0.4, m1 + 0.4], [v[0], e0], {
            lift: [1.2, 1.2],
            deep,
            bevel: 0.3,
            cuts,
            look,
          });
          tile(to, face, [m0 - 0.4, m1 + 0.4], [e1, v[1]], {
            lift: [1.2, 1.2],
            deep,
            bevel: 0.3,
            cuts,
            look,
          });
          const [w0, w1] = [e0 + 0.015, e1 - 0.015];
          if (isVent)
            louvres(to, face, [m0 - 0.6, m1 + 0.6], [w0, w1], 12, 1.1, { ...bright, tone: 0.5 });
          else
            machinery(to, face, [m0 - 0.6, m1 + 0.6], [w0, w1], {
              least: 3.6,
              high: [-0.4, 0.9],
              rng,
            });
        }
    }
    // The band: machinery between solid frames, and three lines over it.
    const sunk = faceOf(side, 6);
    const [z0, z1] = [band.from - band.ends, band.to + band.ends];
    const bays = 7;
    for (let i = 0; i < bays; i++) {
      const [a, b] = [mix(z0, z1, i / bays), mix(z0, z1, (i + 1) / bays)];
      machinery(to, sunk, [a - 1.6, b + 1.6], [0.04, 0.96], { least: 3.6, high: [0.4, 6], rng });
      tile(to, sunk, [a + 1.3, a - 1.3], [0, 1], {
        ...{
          lift: [8.2, 8.2],
          deep: 1,
          bevel: 0.4,
          look: { lot: 0.2, kind: KIND.ceramic, tone: 0.85 },
        },
      });
    }
    for (const k of [0.2, 0.28, 0.72])
      tube(
        to,
        Array.from({ length: 15 }, (_, i) => sunk(mix(z0, z1, i / 14), k, 6.6)),
        0.75,
        { ...bright, tone: 0.7 },
      );
    // The walls of the hold are lined with fins.
    const wall = faceOf(side, 1);
    louvres(to, wall, [hold.from - hold.ends, hold.to + hold.ends], [0.12, 0.8], 15, 2.4, {
      ...bright,
      tone: 0.42,
    });
  }
  hollow(to, rng);
  mouth(to, front, rng);
  rear(to, back, lights, rng);
}

/** In the hold: a row of vessels in saddles, on a floor of machinery. */
function hollow(to: Skin, rng: Rng) {
  const { hold } = TUNING;
  const floor: Place = (z, x, h) => new Vector3(x, BODY_Y + cornersAt(z)[0]![1] + h, z);
  const [z0, z1] = [hold.from - hold.ends * 0.7, hold.to + hold.ends * 0.7];
  machinery(to, floor, [z0, z1], [-19, 19], { least: 5, high: [0.6, 5], rng });
  const many = 5;
  const each = (z0 - z1) / many;
  for (let i = 0; i < many; i++) {
    const z = z0 - each * (i + 0.12);
    const [r, long] = [11, each * 0.76];
    const at = new Vector3(0, BODY_Y + 21, z);
    const bronze = [0.86, 0.66, 0.42] as const;
    const line: [number, number][] = [
      [0, 0.05],
      [0, r * 0.45],
      [0.8, r * 0.5],
      [0.9, r * 0.72],
      [2.6, r * 0.92],
      [4, r],
    ];
    for (let k = 0; k < 3; k++) {
      const l = mix(5, long - 7, k / 2);
      line.push([l, r], [l + 0.05, r * 1.07], [l + 1.4, r * 1.07], [l + 1.45, r]);
    }
    line.push(
      [long - 4, r],
      [long - 2.6, r * 0.92],
      [long - 0.9, r * 0.72],
      [long - 0.8, r * 0.5],
      [long, r * 0.45],
      [long, 0.05],
    );
    to.turned(
      line,
      at,
      new Vector3(0, 0, -1),
      { lot: rng.float(), kind: KIND.titanium, tone: bronze },
      { sides: 40 },
    );
    for (const s of [-1, 1])
      tile(to, floor, [z - long * 0.3 + 2, z - long * 0.3 - 2], s < 0 ? [-15, -6] : [6, 15], {
        ...{
          lift: [12, 12],
          deep: 0,
          bevel: 0.6,
          look: { lot: 0.4, kind: KIND.ceramic, tone: 0.8 },
        },
      });
    for (const x of [-15.5, -13.6, 14.5])
      tube(
        to,
        [0, 0.5, 1].map((k) => new Vector3(x, BODY_Y + 21, z - k * each)),
        0.7,
        { lot: 0.3, kind: KIND.titanium, tone: 0.7 },
      );
  }
}

/** The front: a deep frame, machinery in it, and one round eye that is dark. */
function mouth(to: Skin, front: number, rng: Rng) {
  lined(to, front, 1, 11);
  const face: Place = (x, y, h) => new Vector3(x, BODY_Y + y, front - 11 + h);
  machinery(to, face, [-40, -13], [-12, 17], { least: 4.2, high: [0.5, 5], rng });
  machinery(to, face, [13, 40], [-12, 17], { least: 4.2, high: [0.5, 5], rng });
  tile(to, face, [-12, 12], [-14, 19], {
    lift: [3, 3],
    deep: 0,
    bevel: 0.7,
    look: { lot: 0.3, kind: KIND.ceramic, tone: 0.8 },
  });
  const at = new Vector3(0, BODY_Y + 2.5, front - 8);
  const way = new Vector3(0, 0, 1);
  to.turned(
    [
      [0, 10.2],
      [2.6, 10.2],
      [3.2, 9.6],
      [3.2, 8.4],
      [1.8, 8],
      [1.8, 6.6],
      [2.4, 6.2],
      [2.4, 5.2],
      [0.6, 4.8],
      [0.4, 0.05],
    ],
    at,
    way,
    { lot: 0.8, kind: KIND.titanium, tone: 0.5 },
    { sides: 48 },
  );
}

/** The lining of an open end: it steps down into the body. */
function lined(to: Skin, z: number, way: number, deep: number) {
  for (const side of [-1, 1])
    for (const n of [2, 3, 4, 5, 8, 9]) {
      const face: Place = (d, v, h) => {
        const p = faceOf(side, n)(z - way * 0.6, v, 0);
        return new Vector3(
          p.x * 0.985,
          BODY_Y + 6 + (p.y - BODY_Y - 6) * 0.985,
          z - way * d,
        ).addScaledVector(faceOf(side, n)(z, 0.5, 1).sub(faceOf(side, n)(z, 0.5, 0)), -h);
      };
      const look: Look = { lot: 0.27, kind: KIND.ceramic, tone: 0.75 };
      tile(to, face, [-0.6, deep * 0.4], [0, 1], { lift: [2.6, 2.6], deep: 0.2, bevel: 0.5, look });
      tile(to, face, [deep * 0.4, deep + 1], [0, 1], {
        lift: [4.2, 4.2],
        deep: 0.2,
        bevel: 0.3,
        look: { ...look, kind: KIND.works, tone: 0.5 },
      });
    }
}

/** The rear: a deep frame, two round vents with rings of fins, a keel between them, and louvres under them. */
function rear(to: Skin, back: number, lights: BufferGeometry[], rng: Rng) {
  lined(to, back, -1, 12);
  const face: Place = (x, y, h) => new Vector3(x, BODY_Y + y, back + 12 - h);
  tile(to, face, [-27, 27], [-13, 30], {
    lift: [0, 0],
    deep: 3,
    bevel: 0.1,
    look: { lot: 0.1, kind: KIND.works, tone: 0.3 },
  });
  const way = new Vector3(0, 0, -1);
  const bright: Look = { lot: 0.61, kind: KIND.titanium, tone: 0.55 };
  for (const s of [-1, 1]) {
    const at = new Vector3(s * 13.6, BODY_Y + 10.5, back + 12);
    to.turned(
      [
        [0, 12],
        [6, 12],
        [6.8, 11.4],
        [6.8, 10.4],
        [6, 10],
        [1, 9.6],
      ],
      at,
      way,
      { lot: 0.5, kind: KIND.ceramic, tone: 0.9 },
      { sides: 56 },
    );
    for (let k = 0; k < 4; k++) {
      const r = 9.2 - k * 1.9;
      to.turned(
        [
          [0.5, r],
          [4.6 - k * 0.5, r],
          [4.8 - k * 0.5, r - 0.25],
          [4.6 - k * 0.5, r - 0.5],
          [0.5, r - 0.5],
        ],
        at,
        way,
        bright,
        { sides: 48 },
      );
    }
    for (let k = 0; k < 24; k++) {
      // Blades from the hub to the rim.
      const a = (k / 24) * Math.PI * 2;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const blade: Place = (r, t, h) =>
        new Vector3(at.x + c * r - d * t, at.y + d * r + c * t, back + 12 - h);
      tile(to, blade, [2.4, 9.4], [-0.12, 0.12], {
        lift: [3.4, 3.4],
        deep: 0,
        bevel: 0.05,
        look: { ...bright, tone: 0.4 },
      });
    }
    const ember = new Skin();
    ember.turned(
      [
        [0.7, 9.4],
        [0.8, 0.05],
      ],
      at,
      way,
      { lot: 0, kind: 0, tone: 1 },
      { sides: 40 },
    );
    const g = ember.done();
    g.deleteAttribute('aPlate');
    g.deleteAttribute('color');
    lights.push(g);
    machinery(to, face, s < 0 ? [-26, -2] : [2, 26], [23.4, 28.5], {
      least: 2.6,
      high: [0.6, 3.6],
      rng,
    });
    louvres(to, (y, x, h) => face(x, y, h), [-3, -12], s < 0 ? [-24, -2] : [2, 24], 7, 1, {
      ...bright,
      tone: 0.5,
    });
  }
  tile(to, face, [-1.3, 1.3], [-13, 29], {
    lift: [8, 8],
    deep: 0,
    bevel: 0.6,
    look: { lot: 0.3, kind: KIND.ceramic, tone: 0.9 },
  });
}

/** The stem: plates in layers over a core, conduits in its corners, a stepped root, and at its end the joint that carries the ball. */
function stem(to: Skin, lights: BufferGeometry[], rng: Rng) {
  const { r, square, plate, open, parts } = TUNING.stem;
  const [top, foot] = [RING.r - 19, RING.ball + 13];
  const rAt = (y: number) => mix(r[1], r[0], clamp((y - foot) / (top - foot)) ** 0.8);
  const shaft: Place = (y, q, h) => {
    const [c, s] = [Math.cos(q), Math.sin(q)];
    const k = (Math.abs(c) ** square + Math.abs(s) ** square) ** (-1 / square) * (rAt(y) + h);
    return new Vector3(c * k, y, s * k * 0.86);
  };
  const down = new Vector3(0, -1, 0);
  const alloy = (): Look => ({
    lot: rng.float(),
    kind: rng.float() < 0.4 ? KIND.coat : KIND.ceramic,
    tone: rng.range(0.85, 1.05),
  });
  const bright: Look = { lot: 0.61, kind: KIND.titanium, tone: 0.55 };
  const quarter = Math.PI / 4;
  for (let f = 0; f < 4; f++) {
    const mid = f * 2 * quarter;
    tile(to, shaft, [top + 6, foot - 2], [mid - quarter, mid + quarter], {
      ...{
        lift: [-plate, -plate],
        deep: 1,
        bevel: 0.05,
        cuts: [8, 8],
        look: { lot: 0.2, kind: KIND.works, tone: 0.32 },
      },
    });
    for (let i = 0; i < parts; i++) {
      const [y0, y1] = [mix(top, foot, i / parts) - 0.5, mix(top, foot, (i + 1) / parts) + 0.5];
      const v: Range = [mid - quarter + open, mid + quarter - open];
      tile(to, shaft, [y0, y1], v, {
        lift: [0.7, -0.35],
        deep: 1.4,
        bevel: 0.35,
        cuts: [6, 8],
        look: alloy(),
      });
      // A second, narrower layer, and a hatch or louvres in it.
      const [h0, h1] = [mix(y0, y1, 0.08), mix(y0, y1, 0.8)];
      tile(to, shaft, [h0, h1], [mid - 0.3, mid + 0.3], {
        lift: [1.35, 0.35],
        deep: 0,
        bevel: 0.28,
        cuts: [6, 5],
        look: alloy(),
      });
      if ((i + f) % 2 === 0)
        louvres(
          to,
          (y, q, h) => shaft(y, q, h + 1.1),
          [mix(y0, y1, 0.3), mix(y0, y1, 0.52)],
          [mid - 0.17, mid + 0.17],
          7,
          0.5,
          bright,
        );
      // A clamp over the conduit in the corner.
      const corner = mid + quarter;
      for (const y of [mix(y0, y1, 0.03), mix(y0, y1, 0.5)])
        tile(to, shaft, [y, y - 1.9], [corner - open * 1.02, corner + open * 1.02], {
          ...{
            lift: [0.2, 0.2],
            deep: 1.4,
            bevel: 0.25,
            cuts: [1, 6],
            look: { ...bright, tone: 0.5 },
          },
        });
    }
    lights.push(
      plainTube(
        Array.from({ length: 13 }, (_, i) => shaft(mix(top, foot, i / 12), mid + quarter, -1.25)),
        0.42,
      ),
    );
  }
  // The root: three steps, with studs.
  const root = new Vector3(0, top + 13, 0);
  to.turned(
    [
      [0, 17],
      [8, 17],
      [8.6, 16.4],
      [8.7, 14.6],
      [11, 14.4],
      [11.6, 13.8],
      [11.7, 12.4],
      [14.6, 11.8],
      [15, 11.2],
      [15, 9],
    ],
    root,
    down,
    { lot: 0.33, kind: KIND.ceramic, tone: 0.9 },
    { sides: 48, corner: 3.4 },
  );
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2;
    const q = (Math.abs(Math.cos(a)) ** 3.4 + Math.abs(Math.sin(a)) ** 3.4) ** (-1 / 3.4) * 15.6;
    to.turned(
      [
        [0, 0.62],
        [0.8, 0.62],
        [0.95, 0.45],
        [0.95, 0.03],
      ],
      new Vector3(Math.cos(a) * q, top + 4.4, Math.sin(a) * q),
      down,
      bright,
      { sides: 8 },
    );
  }
  // The joint: bearings, one in the other.
  const at = new Vector3(0, foot + 3, 0);
  to.turned(
    [
      [-1.5, 6],
      [-1.2, 7.4],
      [0.6, 7.8],
      [0.8, 8.8],
      [2.6, 8.8],
      [2.8, 7.4],
      [3.4, 7.4],
      [3.6, 9],
      [5.6, 9],
      [6, 8.4],
      [6.1, 6.8],
      [6.8, 6.8],
      [7, 8],
      [9.6, 8],
    ],
    at,
    down,
    bright,
    { sides: 48 },
  );
}

/** The mount: an outer hoop on the stem, an inner ring that turns in it on two bearings, and a cup with fins behind the ball. */
function mount(to: Skin, rng: Rng) {
  const { ball } = RING;
  const alloy: Look = { lot: 0.42, kind: KIND.ceramic, tone: 0.92 };
  const bright: Look = { lot: 0.61, kind: KIND.titanium, tone: 0.55 };
  const hoop =
    (r: number, wide: number, deep: number, z: number): Place =>
    (a, b, h) => {
      const [c, s] = [Math.cos(b), Math.sin(b)];
      const q = (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** -0.25;
      const far = r + c * q * (wide + h);
      return new Vector3(Math.sin(a) * far, Math.cos(a) * far, z + s * q * (deep + h));
    };
  const round = (p: Place, look: Look, lift: number) => {
    // In quarters: a plate that meets itself has no length.
    for (let i = 0; i < 4; i++)
      for (const v of [
        [-Math.PI, 0],
        [0, Math.PI],
      ] as Range[])
        tile(to, p, [(i / 4) * Math.PI * 2, ((i + 1) / 4) * Math.PI * 2], v, {
          lift: [lift, lift],
          deep: -lift,
          bevel: 0.001,
          cuts: [24, 10],
          look,
        });
  };
  // The outer hoop: a dark ring, and armour over it in ten pieces.
  const outer = hoop(ball + 6.6, 1.7, 5, -1.5);
  round(outer, { lot: 0.2, kind: KIND.works, tone: 0.35 }, 0);
  for (let i = 0; i < 10; i++) {
    const [a0, a1] = [(i + 0.03) / 10, (i + 0.97) / 10].map((k) => (k + 0.05) * Math.PI * 2) as [
      number,
      number,
    ];
    tile(to, outer, [a0, a1], [-2.3, 2.3], {
      lift: [0.85, 0.85],
      deep: 0.4,
      bevel: 0.28,
      cuts: [10, 14],
      look: { ...alloy, lot: rng.float() },
    });
    tile(to, outer, [mix(a0, a1, 0.25), mix(a0, a1, 0.75)], [0.7, 2.0], {
      lift: [1.15, 1.15],
      deep: 0,
      bevel: 0.16,
      cuts: [6, 4],
      look: { ...bright, lot: rng.float() },
    });
  }
  // The inner ring: it turns, so it stands a little aslant. Teeth run round it.
  const lean = (p: Place): Place => {
    const x = new Vector3(1, 0, 0);
    return (a, b, h) => p(a, b, h).applyAxisAngle(x, 0.04);
  };
  const inner = lean(hoop(ball + 2.5, 1.0, 2.6, 0.6));
  round(inner, { lot: 0.7, kind: KIND.titanium, tone: 0.42 }, 0);
  for (let i = 0; i < 36; i++) {
    const [a0, a1] = [((i + 0.2) / 36) * Math.PI * 2, ((i + 0.8) / 36) * Math.PI * 2];
    tile(to, inner, [a0, a1], [0.9, 2.2], {
      lift: [0.4, 0.4],
      deep: 0,
      bevel: 0.1,
      cuts: [2, 3],
      look: { ...bright, tone: i % 3 ? 0.5 : 0.75 },
    });
  }
  // The two bearings it turns on.
  for (const s of [-1, 1]) {
    const at = new Vector3(s * (ball + 3.4), 0, -0.6);
    const way = new Vector3(s, 0, 0);
    to.turned(
      [
        [0, 3.2],
        [3, 3.2],
        [3.1, 5.2],
        [6, 5.6],
        [6.4, 5.2],
        [6.4, 4.7],
        [7, 4.7],
        [7.1, 5.4],
        [8.8, 5.4],
        [9.2, 5],
        [9.2, 3.6],
        [8.6, 3.4],
        [8.6, 2.4],
        [9.5, 2.2],
        [9.7, 1.8],
        [9.7, 0.05],
      ],
      at,
      way,
      { ...bright, lot: 0.5 },
      { sides: 40 },
    );
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      to.turned(
        [
          [0, 0.34],
          [0.4, 0.34],
          [0.5, 0.2],
          [0.5, 0.02],
        ],
        new Vector3(at.x + s * 9.1, Math.sin(a) * 4.3, at.z + Math.cos(a) * 4.3),
        way,
        { ...bright, tone: 0.8 },
        { sides: 6 },
      );
    }
  }
  // The cup, and fins that carry its heat away.
  const cup: [number, number][] = [
    [-1, ball + 4.6],
    [3, ball + 4.4],
    [8, ball + 1.6],
    [13, ball - 3.5],
    [17, ball - 9.5],
    [19, 4.4],
    [21, 4.2],
    [21.4, 3.6],
    [21.4, 0.05],
  ];
  const behind = new Vector3(0, 0, -5);
  to.turned(
    cup,
    behind,
    new Vector3(0, 0, -1),
    { lot: 0.35, kind: KIND.coat, tone: 0.75 },
    { sides: 64 },
  );
  to.turned(
    [
      [-2, ball + 3.6],
      [4, ball + 2.8],
      [10, ball - 1],
      [15, ball - 7],
      [17, 0.05],
    ],
    behind,
    new Vector3(0, 0, -1),
    { lot: 0.3, kind: KIND.works, tone: 0.3 },
    { sides: 48, inside: true },
  );
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const fin: Place = (k, t, h) => {
      const x = clamp(k) * 3;
      const n = Math.min(2, Math.floor(x));
      const [p, q] = [cup[n + 1]!, cup[n + 2]!];
      const [l, r] = [mix(p[0], q[0], x - n), mix(p[1], q[1], x - n)];
      const far = r + h * 0.75;
      return new Vector3(c * far - s * t, s * far + c * t, -5 - l - h * 0.66);
    };
    tile(to, fin, [0.06, 0.98], [-0.22, 0.22], {
      lift: [1.5, 1.0],
      deep: 0.3,
      bevel: 0.08,
      cuts: [9, 1],
      look: { ...bright, tone: 0.62 },
    });
  }
}

/** The seat of a gun: a collar that rises from the armour round a well. */
function seat(to: Skin, at: Vector3, out: Vector3) {
  to.turned(
    [
      [-1.2, 5.6],
      [0.5, 5.4],
      [1.5, 4.7],
      [1.7, 4.4],
      [1.6, 3.9],
      [0.1, 3.7],
    ],
    at,
    out,
    { lot: 0.55, kind: KIND.ceramic, tone: 0.85 },
    { sides: 36 },
  );
  to.turned(
    [
      [0.15, 3.9],
      [0.1, 0.05],
    ],
    at,
    out,
    { lot: 0.2, kind: KIND.works, tone: 0.25 },
    { sides: 24 },
  );
}
/** Where each gun stands, and which way is up for it. */
function gunPlaces(): { at: Vector3; out: Vector3; ahead: Vector3 }[] {
  const from = (place: Place, u: number, v: number, du: number) => {
    const at = place(u, v, 1.4);
    const e = 1e-3;
    const along = place(u + du * e, v, 1.4)
      .sub(at)
      .normalize();
    const across = place(u, v + e, 1.4)
      .sub(at)
      .normalize();
    const out = along.clone().cross(across).normalize();
    if (out.dot(place(u, v, 3).sub(at)) < 0) out.negate();
    return { at, out, ahead: along };
  };
  return [
    ...TUNING.guns.arms.map(([side, a, p]) => from(armOf(side), a, p, 1)),
    ...TUNING.guns.body.map(([side, z, n, v]) => from(faceOf(side, n), z, v, 1000)),
  ];
}

/** The guns, each of which turns by itself. */
export interface Guns {
  /** One gun, and how many stand where. */
  geometry: BufferGeometry;
  many: number;
  turn(mesh: InstancedMesh, t: number): void;
}
export function guns(): Guns {
  const places = gunPlaces();
  const { far, each, moves } = TUNING.guns.turn;
  const [m, q, one] = [new Matrix4(), new Quaternion(), new Vector3(1, 1, 1)];
  const spin = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const stands = places.map(({ at, out, ahead }) => {
    const z = ahead.clone().cross(out).normalize();
    return { at, q: new Quaternion().setFromRotationMatrix(m.makeBasis(ahead, out, z)) };
  });
  // Where gun `i` looks in its `n`-th spell: the same each time the film runs.
  const aim = (i: number, n: number) => {
    const x = Math.abs(Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1;
    return (x * 2 - 1) * far + (i % 2 ? Math.PI : 0);
  };
  return {
    geometry: gun(),
    many: places.length,
    turn(mesh, t) {
      stands.forEach((s, i) => {
        const x = t / each + i * 0.381;
        const n = Math.floor(x);
        const k = clamp((x - n) / moves);
        const a = mix(aim(i, n - 1), aim(i, n), k * k * (3 - 2 * k));
        mesh.setMatrixAt(
          i,
          m.compose(s.at, q.copy(s.q).multiply(spin.setFromAxisAngle(up, a)), one),
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** What all of it is made of. */
export const alloy = () => {
  const { base, sheen, scale, rows } = TUNING;
  return plating({
    ...{ color: '#ffffff', cell: 11, windows: 0 },
    skin: { base, sheen, scale, rows, finer: 2 },
  });
};

export function ring(): Group {
  const ship = new Group();
  const rng = makeRng(derive(0, 'enemy-ring'));
  const to = new Skin();
  const lights: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const bare = side < 0 ? TUNING.bare.left : TUNING.bare.right;
    clad(to, side, [0, bare[0]], rng);
    heart(to, side, bare, rng);
    clad(to, side, [bare[1], END], rng);
    channel(to, side, lights, rng);
    // The blunt end: a frame, and a lid with a dark ring in it.
    const way = new Vector3(Math.cos(END) * side, -Math.sin(END), 0);
    const mid = onArm(side * END, 0, 0);
    const lid: Place = (u, v, h) => onArm(side * END, u, v).addScaledVector(way, h - 0.6);
    tile(to, lid, [-10.6, 11.4], [-12, 12], {
      lift: [0.8, 0.8],
      deep: 2,
      bevel: 0.7,
      look: { lot: 0.3, kind: KIND.ceramic, tone: 0.8 },
    });
    to.turned(
      [
        [0, 7.4],
        [1.4, 7.4],
        [1.8, 7],
        [1.8, 6.2],
        [0.8, 5.8],
        [0.8, 3.6],
        [1.3, 3.4],
        [1.3, 0.05],
      ],
      mid.addScaledVector(way, -0.2),
      way,
      { lot: 0.6, kind: KIND.titanium, tone: 0.5 },
      { sides: 40 },
    );
  }
  hull(to, lights, rng);
  stem(to, lights, rng);
  mount(to, rng);
  for (const { at, out } of gunPlaces()) seat(to, at, out);
  ship.add(new Mesh(to.done(), alloy()));
  const lamp = new MeshBasicMaterial({ color: new Color(...TUNING.lamp) });
  for (const g of lights) ship.add(new Mesh(g, lamp));
  return ship;
}
