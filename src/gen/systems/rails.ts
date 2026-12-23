/** Orbit facts the generators need on top of the sim's `bodyState`. */
import type { BodySpec, OrbitSpec, SystemSpec } from '@/contracts/system';
import type { BodyState } from '@/contracts/transit';
import { C_SU } from '@/contracts/units';
import { hypot, TAU } from '@/core';
import { transitSim } from '@/sim/transit';

const { bodyState } = transitSim;
const NOWHERE: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

const TUNING = {
  /** Instants tested over one period of the slower body of a pair. */
  overlapSamples: 64,
  /** Halvings of the step around the closest sample. */
  refine: 8,
};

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

/** Radius at the top of the pulsation. */
export const maxRadius = (b: BodySpec): number => b.radius * (1 + (b.pulsation?.amplitude ?? 0));

function slowerPeriod(bodies: readonly BodySpec[], a: number, b: number): number {
  let period = 0;
  for (const id of [a, b]) {
    for (let i = id; i >= 0; i = bodies[i]!.parent) {
      period = Math.max(period, bodies[i]!.orbit?.period ?? 0);
    }
  }
  return period;
}

/**
 * Closest approach of two bodies over one period of the slower one. With `rough` it only samples, which is
 * good enough where the caller leaves clearance, and can read some su too much for fast bodies.
 */
export function closestApproach(
  spec: Pick<SystemSpec, 'bodies'>,
  a: number,
  b: number,
  rough = false,
): number {
  const period = slowerPeriod(spec.bodies, a, b);
  const pa = { ...NOWHERE };
  const pb = { ...NOWHERE };
  const apart = (t: number) => {
    bodyState(spec as SystemSpec, a, t, pa);
    bodyState(spec as SystemSpec, b, t, pb);
    return hypot(pa.x - pb.x, pa.y - pb.y);
  };
  let best = apart(0);
  if (period === 0) return best;
  let when = 0;
  let step = period / TUNING.overlapSamples;
  for (let i = 1; i < TUNING.overlapSamples; i++) {
    const d = apart(step * i);
    if (d < best) [best, when] = [d, step * i];
  }
  if (rough) return best;
  // The true minimum lies between two samples.
  for (let i = 0; i < TUNING.refine; i++) {
    step /= 2;
    for (const t of [when - step, when + step]) {
      const d = apart(t);
      if (d < best) [best, when] = [d, t];
    }
  }
  return best;
}
