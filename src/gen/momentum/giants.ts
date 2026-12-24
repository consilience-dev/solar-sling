import type { momentum } from '@/sim';

type Vec = [x: number, y: number, z: number];
type Rock = momentum.FlightRock;

/**
 * Rocks so large that a pilot finds the way by them. Each is made of solid balls, and the view draws the balls of one as
 * one body, so what is seen is what is hit. They stand still.
 */
export interface Giant {
  kind: GiantKind;
  /** Which of `leg.rocks` it is made of. */
  rocks: number[];
}

/** By shape: a long one, one that is split in two, and a round one in a ring of rubble that nobody can hit. */
export type GiantKind = 'long' | 'split' | 'rubble';

/** Balls along a line: how far from the middle, and how large, in radii of the giant. */
const SHAPES: Record<GiantKind, { at: number; radius: number }[]> = {
  long: [
    { at: -1.1, radius: 0.62 },
    { at: -0.38, radius: 0.75 },
    { at: 0.38, radius: 0.7 },
    { at: 1.1, radius: 0.5 },
  ],
  split: [
    { at: -0.83, radius: 0.75 },
    { at: 0.77, radius: 0.65 },
  ],
  rubble: [{ at: 0, radius: 1 }],
};
/** How far out the farthest part of each reaches, in radii. For `rubble` that is its ring. */
export const GIANT_REACH: Readonly<Record<GiantKind, number>> = {
  long: 1.72,
  split: 1.58,
  rubble: 1.8,
};

/** The balls of a giant. `along` is a unit vector: the way it is long. */
export function giantRocks(
  kind: GiantKind,
  { x, y, z }: momentum.FlightPickup,
  radius: number,
  along: Readonly<Vec>,
): Rock[] {
  return SHAPES[kind].map((ball) => {
    const far = ball.at * radius;
    const at = { x: x + along[0] * far, y: y + along[1] * far, z: z + along[2] * far };
    return { ...at, radius: ball.radius * radius, vx: 0, vy: 0, vz: 0 };
  });
}
