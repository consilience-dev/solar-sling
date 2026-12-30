import { acos, cos, exp, log, PI, sin } from '@/core/dmath';
import type { voyage } from '@/sim';

/** The way down of the comparison with the WebGPU page: the same heights at the same times, for an eye without a ship. */
type Vec = voyage.Vec;

export const EYE_WAY = {
  /** Share of the flight, height over the ground, m, and km still to go. The same table as `VIEW.WAY` of that page. */
  way: [
    [0, 2.6e6, 4300],
    [0.1, 7e5, 2700],
    [0.2, 2.0e5, 1500],
    [0.3, 6e4, 800],
    [0.4, 2.2e4, 400],
    [0.5, 1.1e4, 215],
    [0.6, 6500, 125],
    [0.7, 3600, 70],
    [0.8, 1700, 36],
    [0.9, 600, 17],
    [1, 160, 8],
    [1.25, 150, 1.5],
  ] as const,
  /** Degrees that the eye looks under the edge of the world, high up and near the ground. */
  tip: [15, 7] as const,
  seconds: 100,
  fov: 60,
  /** The land counts wholly below the first height, m, and not at all above the second. */
  land: [20_000, 60_000] as const,
  /**
   * Near the ground the height follows the highest land from behind the eye to ahead of it, m, looked at so finely, m. Each
   * place counts by e for so many m that it is higher, so the eye rises softly before a ridge.
   */
  ...{ around: [-900, -600, -300, 0, 300, 600, 900] as const, smooth: 250, soft: 45 },
};

/** A curve without corners through the places of a list. */
function through(list: readonly (readonly [number, number])[], t: number): number {
  let i = 0;
  while (i < list.length - 2 && t > list[i + 1]![0]) i++;
  const a = list[Math.max(i - 1, 0)]!;
  const b = list[i]!;
  const c = list[i + 1]!;
  const d = list[Math.min(i + 2, list.length - 1)]!;
  const wide = c[0] - b[0];
  const x = Math.min(Math.max((t - b[0]) / wide, 0), 1);
  const mb = ((c[1] - a[1]) / (c[0] - a[0])) * wide;
  const mc = ((d[1] - b[1]) / (d[0] - b[0])) * wide;
  const x2 = x * x;
  const x3 = x2 * x;
  return (
    (2 * x3 - 3 * x2 + 1) * b[1] +
    (x3 - 2 * x2 + x) * mb +
    (3 * x2 - 2 * x3) * c[1] +
    (x3 - x2) * mc
  );
}
const HEIGHTS = EYE_WAY.way.map(([t, h]) => [t, log(h)] as const);
const LENGTHS = EYE_WAY.way.map(([t, , far]) => [t, log(far)] as const);
export const EYE_END = EYE_WAY.way.at(-1)![0];

export interface EyeSpot {
  /** Straight up at the eye, the way it goes along the ground, and where it looks. */
  up: Vec;
  head: Vec;
  /** From the planet's middle, m, and the look, radians over level. */
  far: number;
  pitch: number;
}

/**
 * Where the eye is at `t`. `target` is straight up at the landing place, and `head` the way the flight goes there.
 * `landAt` gives the height of the ground under a direction, m, no finer than `wide` m.
 */
export function eyeAt(
  t: number,
  target: Readonly<Vec>,
  head: Readonly<Vec>,
  radius: number,
  landAt: (up: Readonly<Vec>, wide: number) => number,
): EyeSpot {
  const now = Math.min(Math.max(t, 0), EYE_END);
  const height = exp(through(HEIGHTS, now));
  const angle = (-exp(through(LENGTHS, now)) * 1000) / radius;
  const [c, s] = [cos(angle), sin(angle)];
  const up = target.map((x, i) => x * c + head[i]! * s) as Vec;
  const go = target.map((x, i) => head[i]! * c - x * s) as Vec;
  const [low, high] = EYE_WAY.land;
  const counts = Math.min(Math.max((high - height) / (high - low), 0), 1);
  let land = 0;
  if (counts > 0) {
    const { around, smooth, soft } = EYE_WAY;
    const heights = around.map((m) => {
      const a = m / radius;
      return landAt(up.map((x, i) => x * cos(a) + go[i]! * sin(a)) as Vec, smooth);
    });
    const most = Math.max(...heights);
    land =
      (most + soft * log(heights.reduce((s, h) => s + exp((h - most) / soft), 0) / around.length)) *
      counts;
  }
  const dip = acos(radius / (radius + height));
  const near = Math.min(Math.max(1 - log(height / 300) / log(1000), 0), 1);
  const [far, close] = EYE_WAY.tip;
  return {
    ...{ up, head: go, far: radius + land + height },
    pitch: -(dip + ((far + (close - far) * near) * PI) / 180),
  };
}
