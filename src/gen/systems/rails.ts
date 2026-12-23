/** Where bodies are at time t. Formulas: 03-transit-spec.md section 3. */

import type { Vec2 } from '@/contracts/math';
import type { BodySpec, OrbitSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { atan2, cos, sin, TAU } from '@/core';

const NEWTON_STEPS = 6;

/** Position relative to the parent. */
export function orbitPos(o: OrbitSpec, t: number, out: Vec2): Vec2 {
  const m = o.meanAnomaly0 + (TAU * t) / o.period;
  let nu = m;
  let r = o.a;
  if (o.e > 0) {
    let ecc = m + o.e * sin(m);
    for (let i = 0; i < NEWTON_STEPS; i++) {
      ecc -= (ecc - o.e * sin(ecc) - m) / (1 - o.e * cos(ecc));
    }
    nu = 2 * atan2(Math.sqrt(1 + o.e) * sin(ecc / 2), Math.sqrt(1 - o.e) * cos(ecc / 2));
    r = (o.a * (1 - o.e * o.e)) / (1 + o.e * cos(nu));
  }
  const theta = o.argPeri + o.dir * nu;
  out.x = r * cos(theta);
  out.y = r * sin(theta);
  return out;
}

const step: Vec2 = { x: 0, y: 0 };

/** Position in the system frame. */
export function bodyPos(bodies: readonly BodySpec[], id: number, t: number, out: Vec2): Vec2 {
  let x = 0;
  let y = 0;
  for (let i = id; i >= 0; i = bodies[i]!.parent) {
    const orbit = bodies[i]!.orbit;
    if (!orbit) continue;
    orbitPos(orbit, t, step);
    x += step.x;
    y += step.y;
  }
  out.x = x;
  out.y = y;
  return out;
}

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
