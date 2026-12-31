import { Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { KIND } from './look';
import { RING } from './ring-arm';
import { box, type Look, type Place } from './ring-kit';
import { sheet } from './ring-sheet';
import type { Skin } from './shell';

/**
 * What holds the ball: a few heavy curved shells that close behind it and reach forward round it like claws. No two are alike, and
 * the fire shows between them. Their inner sides are blue and straw from its heat.
 */
const TUNING = {
  /** Each shell: where it lies round the ball (turns, from the stem), half as wide, how near its point comes to the front (radians), how far the point leans, and how high it stands. */
  shells: [
    [0.09, 0.118, 0.5, 0.06, 4.2],
    [0.31, 0.1, 0.68, -0.06, 3.6],
    [0.5, 0.084, 0.42, 0.055, 4.6],
    [0.69, 0.108, 0.6, 0.07, 3.8],
    [0.895, 0.09, 0.78, -0.045, 4.4],
  ] as [number, number, number, number, number][],
  back: 2.98,
  /** The dark frame under them: where it runs round the ball, how high and how thick. */
  frames: [
    [1.5, 1.9, 0.05],
    [2.2, 2.0, 0.07],
  ] as [number, number, number][],
} as const;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

export function eye(to: Skin, rng: Rng) {
  // `b`: from the front to the back. `a`: round it.
  const ball: Place = (b, a, h) => {
    const [t, r] = [a * Math.PI * 2, RING.ball + h];
    return new Vector3(
      Math.sin(b) * Math.sin(t) * r,
      Math.sin(b) * Math.cos(t) * r,
      Math.cos(b) * r,
    );
  };
  const inside: Place = (b, a, h) => ball(b, a, 1.4 - h);
  for (const [mid, half, tip, lean, high] of TUNING.shells) {
    const { back } = TUNING;
    // Broad from the back to its shoulder, then in one curve to a hooked point.
    const wide = (b: number) => half * Math.sin((Math.PI / 2) * clamp((b - tip) / 1.05)) ** 1.15;
    const bent = (b: number) => mid + lean * (1 - clamp((b - tip) / 1.1)) ** 2;
    const [low, top] = [
      (b: number) => bent(b) - wide(b) * (lean > 0 ? 1 : 0.94),
      (b: number) => bent(b) + wide(b) * (lean > 0 ? 0.94 : 1),
    ];
    // A sheet has an edge at every whole number across, and a shell has none: it lies between two.
    const up = (a: number) => a - mid + 10.5;
    const on: Place = (b, a, h) => ball(b, a + mid - 10.5, h);
    const look: Look = { lot: rng.float(), kind: KIND.ceramic, tone: rng.range(0.9, 1.05) };
    const each = {
      along: [tip, back] as const,
      ...{ low: (b: number) => up(low(b)), top: (b: number) => up(top(b)) },
      ...{ scale: RING.ball, step: 0.7, swell: 0 },
    };
    sheet(to, on, {
      ...each,
      ...{ high: (b) => high - 1.3 * (1 - clamp((b - tip) / 0.9)), deep: () => -1.4, look },
    });
    // What the fire shines on.
    sheet(to, (b, a, h) => inside(b, a + mid - 10.5, h), {
      ...each,
      ...{ high: () => 0, deep: () => 0.4, look: { ...look, kind: KIND.tempered, tone: 0.34 } },
    });
  }
  // Under them, dark: the frame they turn on.
  for (const [b, h, w] of TUNING.frames) {
    const many = 40;
    for (let i = 0; i < many; i++) {
      const a = i / many;
      const tall = h + (i % 5 === 2 ? 0.6 : i % 3 === 0 ? 0.3 : 0);
      box(to, ball, [b - w, b + w], [a + 0.002, a + 1 / many - 0.002], [0.8, tall], {
        ...{ lot: (i * 0.37) % 1, kind: KIND.works, tone: 0.9 },
      });
    }
  }
  // The joints on which it turns, one larger than the other.
  for (const s of [-1, 1]) {
    const k = s < 0 ? 1 : 0.8;
    const at = new Vector3(s * (RING.ball + 2.6), 0, -1);
    const line = [
      [-2, 3],
      [1, 3],
      [1.4, 3.8],
      [2.6, 3.8],
      [3, 3.3],
      [3, 2.6],
      [2.4, 2.4],
      [2.4, 1.5],
      [3.2, 1.2],
      [3.2, 0.02],
    ] as const;
    for (let i = 0; i + 1 < line.length; i++)
      to.turned(
        [line[i]!, line[i + 1]!].map(([l, r]) => [l, r * k] as const),
        at,
        new Vector3(s, 0, 0),
        { lot: 0.5 + s * 0.1, kind: KIND.titanium, tone: 0.62 },
        { sides: 32 },
      );
  }
}
