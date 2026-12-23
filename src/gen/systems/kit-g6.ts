/** Helpers for the two systems whose massive bodies all move: the binary black hole and the star cluster. */
import type { Vec2 } from '@/contracts/math';
import type { BodySpec, FieldSpec, OrbitSpec, SystemSpec } from '@/contracts/system';
import type { BodyState } from '@/contracts/transit';
import { C_SU } from '@/contracts/units';
import { atan2, cos, hypot, sin, sinh, TAU, tanh } from '@/core';
import { transitSim } from '@/sim/transit';
import { type Draft, parEntryW } from './kit';
import { addPickup, type HarvestArc } from './pickups';
import { orbitBeta } from './rails';
import { TABLES } from './tables';
import type { GenParams } from './types';

const TUNING = {
  /** Steps of the straight flight used to measure how hard ripples push. */
  rippleSteps: 160,
  pathPoints: 160,
  pathError: 0.5,
};

/** Signed angular speed of an orbit, rad/s. */
export const angularSpeed = (o: OrbitSpec): number => (o.dir * TAU) / o.period;

type Ripples = Extract<FieldSpec, { kind: 'gwave' }>;

/**
 * Largest change of heading, in rad, that ripples around the origin give a ship coasting straight
 * down any of the entry lanes at par speed.
 */
export function rippleDeflection(
  spec: Pick<SystemSpec, 'radius' | 'entryLanes'>,
  f: Ripples,
  p: GenParams,
): number {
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
      const push = f.amplitude * cos(2 * (atan2(y, x) - f.omega * t) + (TAU * r) / f.wavelength);
      sideways += (push * x * dt) / r;
    }
    worst = Math.max(worst, Math.abs(sideways) / sinh(w));
  }
  return worst;
}

/** Something that moves on rails: its place at time t, and a speed in su/s it never exceeds. */
export interface Mover {
  speed: number;
  at(t: number, out: Vec2): void;
}

/**
 * One orbit as a table of points, for placing many bodies without solving Kepler's equation each time.
 * It follows changes of the orbit's phase, direction and orientation, but not of its size or shape.
 * Between the points it is off by at most `pathError`.
 */
export function orbitPath(body: BodySpec): Mover {
  const orbit = body.orbit!;
  const n = TUNING.pathPoints;
  const upright: OrbitSpec = { ...orbit, argPeri: 0, meanAnomaly0: 0, dir: 1 };
  // bodyState reads nothing but the bodies.
  const alone = { bodies: [{ ...body, parent: -1, orbit: upright }] } as unknown as SystemSpec;
  const xy = new Float64Array(2 * (n + 1));
  const p: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
  for (let i = 0; i <= n; i++) {
    transitSim.bodyState(alone, 0, (orbit.period * i) / n, p);
    xy[2 * i] = p.x;
    xy[2 * i + 1] = p.y;
  }
  let angle = Number.NaN;
  let c = 1;
  let s = 0;
  return {
    speed: C_SU * orbitBeta(orbit) * Math.sqrt((1 + orbit.e) / (1 - orbit.e)),
    at(t, out) {
      if (angle !== orbit.argPeri) {
        angle = orbit.argPeri;
        c = cos(angle);
        s = sin(angle);
      }
      const laps = orbit.meanAnomaly0 / TAU + t / orbit.period;
      const k = (laps - Math.floor(laps)) * n;
      const i = 2 * Math.min(n - 1, Math.floor(k));
      const part = k - i / 2;
      const x = xy[i]! + part * (xy[i + 2]! - xy[i]!);
      const y = orbit.dir * (xy[i + 1]! + part * (xy[i + 3]! - xy[i + 1]!));
      out.x = c * x - s * y;
      out.y = s * x + c * y;
    },
  };
}

/** `inner` riding along with `outer`, for the stars of a pair. */
export function nested(outer: Mover, inner: Mover): Mover {
  const p = { x: 0, y: 0 };
  return {
    speed: outer.speed + inner.speed,
    at(t, out) {
      outer.at(t, p);
      inner.at(t, out);
      out.x += p.x;
      out.y += p.y;
    },
  };
}

/** The most `orbitPath` can be off on a stage-sized orbit, su. */
export const pathError = TUNING.pathError;

export interface Encounter {
  /** Closest approach of the centres, su. */
  nearest: number;
  /** Seconds the centres spend closer than `watch`. */
  within: number;
}

export interface Watch {
  from: number;
  to: number;
  /** Time between samples once the bodies are near each other. */
  step: number;
  /** Distances beyond this do not matter and are not exact. */
  watch: number;
  /** Stop as soon as they come closer than this. */
  floor?: number;
}

/** How close two bodies come. Skips ahead while they are too far apart to matter. */
export function encounter(a: Mover, b: Mover, o: Watch): Encounter {
  const closing = Math.max(a.speed + b.speed, 1e-6);
  const pa = { x: 0, y: 0 };
  const pb = { x: 0, y: 0 };
  let nearest = Number.POSITIVE_INFINITY;
  let near = 0;
  const last = Math.ceil((o.to - o.from) / o.step);
  for (let i = 0; i <= last; ) {
    const t = o.from + i * o.step;
    a.at(t, pa);
    b.at(t, pb);
    const gap = Math.sqrt((pa.x - pb.x) * (pa.x - pb.x) + (pa.y - pb.y) * (pa.y - pb.y));
    nearest = Math.min(nearest, gap);
    if (nearest < (o.floor ?? 0)) break;
    if (gap < o.watch) near++;
    i += Math.max(1, Math.floor((gap - o.watch) / closing / o.step));
  }
  return { nearest, within: near * o.step };
}

/** True when a circle of `reach` around the fixed point (x, y) stays free of the body for `seconds`. */
export function staysAway(
  m: Mover,
  x: number,
  y: number,
  reach: number,
  seconds: number,
  step: number,
): boolean {
  const fixed: Mover = {
    speed: 0,
    at(_t, out) {
      out.x = x;
      out.y = y;
    },
  };
  return (
    encounter(m, fixed, { from: 0, to: seconds, step, watch: reach, floor: reach }).nearest >= reach
  );
}

/** Splits a total into equal pieces of about `piece`, and says how many there are. */
export function portions(
  total: number,
  kind: keyof typeof TABLES.loot.piece,
): [n: number, each: number] {
  const n = Math.max(1, Math.round(total / TABLES.loot.piece[kind]));
  return [n, total / n];
}

type Prize = readonly [kind: keyof typeof TABLES.loot.piece, amount: number];

/** Puts prizes at the ends of these arcs in turn, each one step further round than the one before. */
export function addPrizes(d: Draft, arcs: readonly HarvestArc[], prizes: readonly Prize[]): void {
  prizes.forEach(([kind, amount], i) => {
    const { spots, beyond } = arcs[i % arcs.length]!;
    const step = beyond.angle0 - spots.at(-1)!.angle0;
    const angle0 = beyond.angle0 + step * Math.floor(i / arcs.length);
    addPickup(d, kind, amount, { ...beyond, angle0 });
  });
}
