/** Orbit facts the generators need on top of the sim's `bodyState`. */
import type { BodySpec, OrbitSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { TAU } from '@/core';

/** Mean orbital speed around the parent, in units of light speed. */
export const orbitBeta = (o: OrbitSpec): number => (TAU * o.a) / (o.period * C_SU);

/** Highest speed the body can reach in the system frame. */
export function maxBeta(bodies: readonly BodySpec[], id: number): number {
  let sum = 0;
  for (let i = id; i >= 0; i = bodies[i]!.parent) {
    const o = bodies[i]!.orbit;
    if (o) sum += orbitBeta(o) * Math.sqrt((1 + o.e) / (1 - o.e));
  }
  return sum;
}

/** Closest and farthest distance of the body's centre from the origin, over all time. */
export function radialExtent(bodies: readonly BodySpec[], id: number): { lo: number; hi: number } {
  let lo = 0;
  let hi = 0;
  for (let i = id; i >= 0; i = bodies[i]!.parent) {
    const o = bodies[i]!.orbit;
    if (!o) continue;
    const near = o.a * (1 - o.e);
    const far = o.a * (1 + o.e);
    lo = Math.max(0, lo - far, near - hi);
    hi += far;
  }
  return { lo, hi };
}
