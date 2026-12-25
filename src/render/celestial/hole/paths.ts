/**
 * Every way light can take past a hole without spin, worked out once. Lengths are in horizon radii.
 *
 * A path of impact parameter b is one curve u(psi) = 1 / r, wherever the eye stands on it. So one table of curves holds
 * for ever, and an eye at another distance only starts at another angle along them. That is one short row of numbers for
 * each frame (`eyeRow`). A pixel then finds where its bent ray meets the gas by looking it up, without any steps.
 *
 * Rows for light that comes by (b > SHADOW) count psi from the point nearest to the hole. Rows for light that falls in
 * count it from infinity inward.
 */

import { SHADOW_RADIUS } from '../../bodies/blackhole/geodesic';

export const PATHS = {
  /** Values of b on each side of the shadow's edge. */
  rows: 384,
  /** Points along each path. */
  columns: 256,
  /** Rows crowd toward the shadow's edge, where the light goes round and round. */
  crowd: 4,
} as const;

const TUNING = { step: 0.012, maxSweep: 14, closest: 0.3, square: 0.1 };
const { rows: H, columns: W, crowd } = PATHS;

/** The impact parameter of a row. */
export function impactOfRow(row: number, passes: boolean): number {
  const x = (Math.max(row, TUNING.closest) / (H - 1)) ** crowd;
  if (!passes) return SHADOW_RADIUS * (1 - x * (1 - 1e-4));
  return SHADOW_RADIUS / Math.max(1 - x, 1e-4);
}

/** Where a b lies among the rows, the other way round. */
export const rowOfImpact = (b: number): number =>
  (H - 1) * (b > SHADOW_RADIUS ? 1 - SHADOW_RADIUS / b : 1 - b / SHADOW_RADIUS) ** (1 / crowd);

export interface Paths {
  /** u for each column, one row after the other: first those that pass (as u b), then those that fall in (as u). */
  curves: Float32Array;
  /** The whole angle of each row: nearest point to infinity, or infinity to the horizon. */
  whole: Float64Array;
}

const pull = (u: number) => u * (1.5 * u - 1);

/** u at evenly spaced angles from a start, until `isOver`. */
function follow(u0: number, w0: number, isOver: (u: number) => boolean): number[] {
  const h = TUNING.step;
  const at = [u0];
  let [u, w] = [u0, w0];
  for (let i = 0; i * h < TUNING.maxSweep; i++) {
    const k1 = pull(u);
    const k2 = pull(u + 0.5 * h * w);
    const k3 = pull(u + 0.5 * h * w + 0.25 * h * h * k1);
    const k4 = pull(u + h * w + 0.5 * h * h * k2);
    u += h * w + ((h * h) / 6) * (k1 + k2 + k3);
    w += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    at.push(u);
    if (isOver(u)) break;
  }
  return at;
}

/** 1 / the least distance of light that comes by: the root of u^2 - u^3 = 1 / b^2 below 2 / 3. */
export function nearestU(b: number): number {
  let u = Math.min(1 / b, 0.6);
  for (let i = 0; i < 60; i++) {
    const slope = 2 * u - 3 * u * u;
    const next = u - (u * u - u ** 3 - 1 / (b * b)) / Math.max(slope, 1e-4);
    u = Math.min(2 / 3, Math.max(0, next));
  }
  return u;
}

export function makePaths(): Paths {
  const curves = new Float32Array(W * H * 2);
  const whole = new Float64Array(H * 2);
  for (let j = 0; j < 2 * H; j++) {
    const passes = j < H;
    const b = impactOfRow(j % H, passes);
    const line = passes ? follow(nearestU(b), 0, (u) => u < 0) : follow(0, 1 / b, (u) => u > 1);
    const n = line.length - 1;
    const [last, end] = [line[n - 1]!, line[n]!];
    const goal = passes ? 0 : 1;
    const reaches = passes ? end <= 0 : end >= 1;
    const count = reaches ? n - 1 + (goal - last) / (end - last) : n;
    whole[j] = count * TUNING.step;
    const scale = passes ? b : 1;
    for (let i = 0; i < W; i++) {
      const t = (i / (W - 1)) * count;
      const k = Math.min(n - 1, Math.floor(t));
      curves[j * W + i] = scale * (line[k]! + (line[k + 1]! - line[k]!) * (t - k));
    }
  }
  return { curves, whole };
}

/** The angle along a row at which the light is at 1 / u. Null where it never comes so near. */
export function angleAt({ curves, whole }: Paths, j: number, u: number): number | null {
  const passes = j < H;
  const goal = passes ? u * impactOfRow(j, true) : u;
  const at = (i: number) => curves[j * W + i]!;
  if (passes && goal >= at(0)) return null;
  let [lo, hi] = [0, W - 1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (at(mid) > goal === passes) lo = mid;
    else hi = mid;
  }
  const part = (goal - at(lo)) / (at(hi) - at(lo) || 1);
  return ((lo + part) / (W - 1)) * whole[j]!;
}

/** Sine of the angle between the way to the hole and a ray of this b, for an eye at rest at `distance`. */
export const sineOf = (b: number, distance: number): number =>
  (b * Math.sqrt(1 - 1 / distance)) / distance;

/**
 * What a frame needs for each row, four numbers: the whole angle, where the eye stands, the angle at which the path
 * crosses `outer`, and nothing. For light that passes, the second is the angle of the eye along the path over what it
 * would be on a straight line. Both go to 0 together where a ray leaves the eye square to the hole, so that only their
 * share is smooth. For light that falls in it is the difference of the two.
 */
export function eyeRow(paths: Paths, distance: number, outer: number, into: Float32Array): void {
  for (let j = 0; j < 2 * H; j++) {
    const passes = j < H;
    const sine = sineOf(impactOfRow(j % H, passes), distance);
    const straight = passes ? Math.acos(Math.min(1, sine)) : Math.asin(Math.min(1, sine));
    const at = passes && straight < TUNING.square ? null : angleAt(paths, j, 1 / distance);
    into[4 * j] = paths.whole[j]!;
    // Past the last ray there is, the numbers run on as they were going.
    if (at === null) into[4 * j + 1] = j < 2 ? 1 : 2 * into[4 * j - 3]! - into[4 * j - 7]!;
    else into[4 * j + 1] = passes ? at / straight : at - straight;
    into[4 * j + 2] = angleAt(paths, j, 1 / outer) ?? 0;
    into[4 * j + 3] = 0;
  }
}

/** One such row for each of many distances, from endlessly far (the first) to `least`, evenly in 1 / distance. */
export function eyeTable(paths: Paths, least: number, lines: number, outer: number): Float32Array {
  const long = 8 * H;
  const out = new Float32Array(long * lines);
  for (let i = 0; i < lines; i++) {
    const distance = i === 0 ? 1e6 : (least * (lines - 1)) / i;
    eyeRow(paths, distance, outer, out.subarray(i * long, (i + 1) * long));
  }
  return out;
}
