import { cos, sin } from '@/core/dmath';
import type { flight } from '@/sim';
import { dot, length, minus, plus, times, unit } from '@/sim/modes/ring-race/pilots';

export { dot, length, minus, plus, times, unit };

export type Vec = flight.Dir;

export const cross = (a: Readonly<Vec>, b: Readonly<Vec>): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** What is left of `a` across the unit vector `n`. */
export const across = (a: Readonly<Vec>, n: Readonly<Vec>): Vec => plus(a, n, -dot(a, n));

/** Some unit vector across `n`, as near to `wish` as it gets. */
export function beside(n: Readonly<Vec>, wish: Readonly<Vec>): Vec {
  const off = across(wish, n);
  if (length(off) > 1e-6) return unit(off);
  return unit(across(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n));
}

/** From the unit vector `a` so many radians toward `side`, which is a unit vector across it. */
export const swung = (a: Readonly<Vec>, side: Readonly<Vec>, angle: number): Vec =>
  plus(times(a, cos(angle)), side, sin(angle));

export const middle = (all: readonly number[]): number =>
  [...all].sort((a, b) => a - b)[all.length >> 1] ?? Number.NaN;
export const mean = (all: readonly number[]): number =>
  all.reduce((sum, x) => sum + x, 0) / (all.length || 1);
