/** Helpers for the two systems whose massive bodies all move: the binary black hole and the star cluster. */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, FieldSpec, OrbitSpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { atan2, cos, hypot, sinh, TAU, tanh } from '@/core';
import { addBody, circular, type Draft, type LooseBody, makeStation, parEntryW } from './kit';
import { bodyPos, maxBeta } from './rails';
import { TABLES } from './tables';
import type { GenParams } from './types';

const TUNING = {
  buoyRadius: 1.5,
  /** Steps of the straight flight used to measure how hard ripples push. */
  rippleSteps: 160,
};

/** A harmless survey buoy: the body a barycentre needs so that fields and pairs can refer to it. */
export function addBuoy(d: Draft, rng: Rng, name: string, orbit: OrbitSpec | null = null) {
  const buoy: LooseBody = {
    ...makeStation(rng, name, 'beacon'),
    radius: TUNING.buoyRadius,
    anchor: null,
  };
  return addBody(d, buoy, -1, orbit);
}

export interface PairOpts {
  /** Heavier body first. */
  bodies: readonly [LooseBody, LooseBody];
  /** Mass of the second over mass of the first, 0 to 1. */
  ratio: number;
  separation: number;
  /** Relative speed of the two, in units of light speed. */
  beta: number;
  /** Direction from the barycentre to the first body at t = 0, rad from +x. */
  angle: number;
  dir: 1 | -1;
  /** Body the pair circles, or -1 for the origin. */
  parent?: number;
}

/** Two bodies on opposite sides of their common centre of mass, going round it in step. */
export function addPair(d: Draft, o: PairOpts): [BodySpec, BodySpec] {
  const share = [o.ratio / (1 + o.ratio), 1 / (1 + o.ratio)] as const;
  const add = (i: 0 | 1) =>
    addBody(
      d,
      o.bodies[i],
      o.parent ?? -1,
      circular(share[i] * o.separation, share[i] * o.beta, o.angle + (i * TAU) / 2, o.dir),
    );
  return [add(0), add(1)];
}

/** Signed angular speed of an orbit, rad/s. */
export const angularSpeed = (o: OrbitSpec): number => (o.dir * TAU) / o.period;

type Ripples = Extract<FieldSpec, { kind: 'gwave' }>;

/**
 * Largest change of heading, in rad, that ripples around the origin give a ship coasting straight
 * down any of the entry lanes at par speed.
 */
export function rippleDeflection(spec: Pick<SystemSpec, 'radius' | 'entryLanes'>, f: Ripples, p: GenParams): number {
  const w = parEntryW(p);
  const speed = C_SU * tanh(w);
  let worst = 0;
  for (const { offset: x } of spec.entryLanes) {
    const half = Math.sqrt(spec.radius * spec.radius - x * x);
    const dt = (2 * half) / speed / TUNING.rippleSteps;
    let sideways = 0;
    for (let i = 0; i < TUNING.rippleSteps; i++) {
      const t = (i + 0.5) * dt;
      const y = speed * t - half;
      const r = Math.max(hypot(x, y), 1e-6);
      const push =
        f.amplitude * cos(2 * (atan2(y, x) - f.omega * t) + (TAU * r) / f.wavelength);
      sideways += (push * x * dt) / r;
    }
    worst = Math.max(worst, Math.abs(sideways) / sinh(w));
  }
  return worst;
}

export interface Encounter {
  /** Closest approach of the centres, su. */
  nearest: number;
  /** Share of the time the centres spend closer than `watch`. */
  within: number;
}

/**
 * How close two bodies come during the first `seconds`. Skips ahead while they are too far apart to
 * matter, and samples every `step` seconds once they are near. Distances beyond `watch` are not exact.
 */
export function encounter(
  bodies: readonly BodySpec[],
  a: number,
  b: number,
  watch: number,
  seconds: number,
  step: number,
): Encounter {
  const closing = Math.max((maxBeta(bodies, a) + maxBeta(bodies, b)) * C_SU, 1e-6);
  const pa = { x: 0, y: 0 };
  const pb = { x: 0, y: 0 };
  let nearest = Number.POSITIVE_INFINITY;
  let near = 0;
  for (let i = 0; i * step <= seconds; ) {
    bodyPos(bodies, a, i * step, pa);
    bodyPos(bodies, b, i * step, pb);
    const gap = hypot(pa.x - pb.x, pa.y - pb.y);
    nearest = Math.min(nearest, gap);
    if (gap < watch) near++;
    i += Math.max(1, Math.floor((gap - watch) / closing / step));
  }
  return { nearest, within: (near * step) / seconds };
}

/** True when a circle of `reach` around the fixed point (x, y) stays free of the body for `seconds`. */
export function staysAway(
  bodies: readonly BodySpec[],
  id: number,
  x: number,
  y: number,
  reach: number,
  seconds: number,
  step: number,
): boolean {
  const speed = Math.max(maxBeta(bodies, id) * C_SU, 1e-6);
  const at = { x: 0, y: 0 };
  for (let t = 0; t <= seconds; ) {
    bodyPos(bodies, id, t, at);
    const gap = hypot(at.x - x, at.y - y) - reach;
    if (gap < 0) return false;
    t += Math.max(step, gap / speed);
  }
  return true;
}

/** Splits a total into equal pieces of about `piece`, and says how many there are. */
export function portions(total: number, kind: keyof typeof TABLES.loot.piece): [n: number, each: number] {
  const n = Math.max(1, Math.round(total / TABLES.loot.piece[kind]));
  return [n, total / n];
}
