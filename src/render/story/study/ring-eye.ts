import { Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { KIND } from './look';
import { RING } from './ring-arm';
import { box, type Look, type Place, prism, type Range, slab } from './ring-kit';
import type { Skin } from './shell';

/**
 * What holds the ball: a shell of heavy splinters that does not close. No two are alike, one is missing, and the fire shows through
 * every gap. Their inner sides are blue and straw from its heat.
 */
const TUNING = {
  /** Each splinter: from and to round the ball (turns, from the stem), from and to away from its front (radians), and how high it stands. */
  shards: [
    [0.045, 0.2, 0.86, 1.42, 4.6],
    [0.225, 0.36, 0.7, 1.34, 5.6],
    [0.385, 0.455, 0.98, 1.4, 4.2],
    [0.58, 0.725, 0.76, 1.38, 5.2],
    [0.755, 0.94, 0.9, 1.44, 4.4],
    [0.02, 0.15, 1.5, 2.12, 7.0],
    [0.175, 0.33, 1.42, 2.05, 5.4],
    [0.355, 0.52, 1.5, 2.2, 7.4],
    [0.545, 0.665, 1.46, 2.0, 5.8],
    [0.69, 0.83, 1.45, 2.14, 7.0],
    [0.855, 0.99, 1.52, 2.05, 5.6],
    [0.0, 0.27, 2.12, 2.86, 6.2],
    [0.3, 0.6, 2.24, 2.92, 7.2],
    [0.63, 0.96, 2.16, 2.88, 6.0],
  ] as [number, number, number, number, number][],
  /** Where frames run round it, how high, and how thick. */
  frames: [
    [1.41, 2.6, 0.05],
    [2.12, 2.8, 0.06],
  ] as [number, number, number][],
} as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function eye(to: Skin, rng: Rng) {
  const ball: Place = (a, b, h) => {
    const [t, r] = [a * Math.PI * 2, RING.ball + h];
    return new Vector3(
      Math.sin(b) * Math.sin(t) * r,
      Math.sin(b) * Math.cos(t) * r,
      Math.cos(b) * r,
    );
  };
  const inside: Place = (a, b, h) => ball(a, b, 1.5 - h);
  for (const [a0, a1, b0, b1, high] of TUNING.shards) {
    const lean = rng.range(-0.02, 0.02);
    const c = () => rng.range(0.06, 0.24) * (b1 - b0);
    const rows = [
      [a0, b0 + c(), b1 - c()],
      [mix(a0, a1, 0.24), b0 - lean, b1],
      [mix(a0, a1, 0.7), b0 + lean, b1],
      [a1, b0 + c(), b1 - c()],
    ] as const;
    const look: Look = {
      lot: rng.float(),
      kind: rng.float() < 0.3 ? KIND.coat : KIND.ceramic,
      tone: rng.range(0.9, 1.1),
    };
    const lift: Range = [high - rng.range(0, 1.2), high];
    slab(to, ball, { rows, lift, deep: -1.6, bevel: 0.09, look });
    slab(to, inside, {
      rows,
      lift: [0, 0],
      deep: 0.8,
      bevel: 0.06,
      look: { ...look, kind: KIND.tempered, tone: 0.8 },
    });
    // A second skin on it, and small parts along its edge.
    const [m0, m1] = [mix(a0, a1, rng.range(0.14, 0.3)), mix(a0, a1, rng.range(0.6, 0.86))];
    const [n0, n1] = [mix(b0, b1, rng.range(0.2, 0.34)), mix(b0, b1, rng.range(0.62, 0.8))];
    slab(to, ball, {
      rows: [
        [m0, mix(n0, n1, 0.3), n1],
        [mix(m0, m1, 0.3), n0, n1],
        [m1, n0, mix(n0, n1, 0.7)],
      ],
      ...{
        lift: [high + 0.5, high + 0.7],
        deep: -high + 1,
        bevel: 0.07,
        look: { ...look, lot: rng.float(), kind: KIND.ceramic },
      },
    });
    const many = Math.round((a1 - a0) * 60);
    for (let i = 0; i < many; i++) {
      const a = mix(a0 + 0.012, a1 - 0.012, (i + rng.float() * 0.5) / many);
      const isIn = rng.float() < 0.5;
      const b = isIn ? b0 + 0.03 : b1 - 0.05;
      box(
        to,
        ball,
        [a, a + rng.range(0.004, 0.011)],
        [b - 0.04, b + 0.05],
        [1.4, high * rng.range(0.55, 0.92)],
        {
          ...{
            lot: rng.float(),
            kind: rng.float() < 0.5 ? KIND.works : KIND.titanium,
            tone: rng.range(0.6, 1),
          },
        },
      );
    }
  }
  for (const [b, h, w] of TUNING.frames) {
    const many = 34;
    for (let i = 0; i < many; i++) {
      const a = i / many;
      const tall = h + (i % 5 === 2 ? 1.1 : i % 3 === 0 ? 0.5 : 0);
      box(to, ball, [a + 0.002, a + 1 / many - 0.002], [b - w, b + w], [1, tall], {
        ...{ lot: (i * 0.37) % 1, kind: i % 4 ? KIND.works : KIND.tempered, tone: 0.9 },
      });
      box(to, inside, [a, a + 1 / many], [b - w, b + w], [-0.2, 0.3], {
        lot: 0.2,
        kind: KIND.tempered,
        tone: 0.6,
      });
    }
  }
  // The joints it turns on: stepped, with small locks round them, one larger than the other.
  for (const s of [-1, 1]) {
    const k = s < 0 ? 1 : 0.8;
    const at = new Vector3(s * (RING.ball + 4), 0, -1);
    const way = new Vector3(s, 0, 0);
    prism(
      to,
      [
        [-2.6, 3 * k],
        [1, 3 * k],
        [1.2, 4.2 * k],
        [2.6, 4.2 * k],
        [3, 3.8 * k],
        [3, 3.1 * k],
        [2.3, 2.9 * k],
        [2.3, 2 * k],
        [3.5, 1.7 * k],
        [3.8, 1.3 * k],
        [3.8, 0.02],
      ],
      at,
      way,
      { lot: 0.5 + s * 0.1, kind: KIND.titanium, tone: 0.62 },
      { sides: 14, turn: 0.2 },
    );
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const on: Place = (u, v, h) =>
        new Vector3(
          at.x + s * h,
          Math.sin(a) * u + Math.cos(a) * v,
          at.z + Math.cos(a) * u - Math.sin(a) * v,
        );
      box(to, on, [3.2 * k, 4.4 * k], [-0.3, 0.3], [1, 3.2 + (i % 3) * 0.25], {
        lot: i * 0.09,
        kind: KIND.coat,
        tone: 0.9,
      });
    }
  }
}
