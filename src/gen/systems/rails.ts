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

/** Closest approach of two bodies over one period of the slower one. */
export function closestApproach(spec: Pick<SystemSpec, 'bodies'>, a: number, b: number): number {
  const period = slowerPeriod(spec.bodies, a, b);
  const pa = { ...NOWHERE };
  const pb = { ...NOWHERE };
  let best = Number.POSITIVE_INFINITY;
  const n = period > 0 ? TUNING.overlapSamples : 1;
  for (let i = 0; i < n; i++) {
    const t = (period * i) / n;
    bodyState(spec as SystemSpec, a, t, pa);
    bodyState(spec as SystemSpec, b, t, pb);
    best = Math.min(best, hypot(pa.x - pb.x, pa.y - pb.y));
  }
  return best;
}
