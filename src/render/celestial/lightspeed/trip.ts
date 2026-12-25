/**
 * What the sky near light speed looks like at each speed. The level is the base-2 logarithm of the shift dead ahead, as
 * in ../../crossing/boost.ts: 0 is at rest, 1.77 is picture 16 of the look, 2.31 is picture 17.
 */
const TUNING = {
  /** Where the rainbow lies on the sky at rest: this far from straight ahead. Speed pulls it forward. */
  atRest: 1.471,
  /** The sky at rest gives way to this one between these levels. */
  cover: [0.35, 1.3],
  rainbow: [0.45, 1.25],
  bubble: [0.9, 1.6],
  /** The red cloud lights up, stays, and goes out as what is behind is shifted out of sight. */
  cloud: { up: [0.6, 1.45], down: [1.78, 2.36], rest: 0.1, out: [2.5, 3.2] },
} as const;

const smooth = ([from, to]: readonly [number, number], x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export interface Bow {
  /** How much narrower the tangent of half an angle is seen than at rest. */
  stretch: number;
  /** Angle of the rainbow from straight ahead. */
  ring: number;
  /** All from 0 to 1: how much of the sky at rest is replaced, and the strength of each part. */
  cover: number;
  rainbow: number;
  bubble: number;
  cloud: number;
}

export function bowAt(level: number): Bow {
  const at = Math.max(0, level);
  const stretch = 2 ** at;
  const { cloud } = TUNING;
  const dark = 1 - (1 - cloud.rest) * smooth(cloud.down, at);
  return {
    stretch,
    ring: 2 * Math.atan(Math.tan(TUNING.atRest / 2) / stretch),
    cover: smooth(TUNING.cover, at),
    rainbow: smooth(TUNING.rainbow, at),
    bubble: smooth(TUNING.bubble, at),
    cloud: smooth(cloud.up, at) * dark * (1 - smooth(cloud.out, at)),
  };
}

/** The two pictures of the look, as speeds. */
export const LEVELS = { cloud: 1.77, black: 2.31 } as const;
