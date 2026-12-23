import { clamp, lerp } from '@/core/dmath';
import type { GhostEvent, GhostRun, GhostShip, Held, Track, Vec } from './types';
import { FLAGS, STRIDE, samplesIn, UNITS } from './units';

/**
 * Plays a run back from its track, at any moment and in any order, so pausing, slowing down and going back need
 * nothing more. The flight model is not asked, so an old run plays after the model has changed.
 */

/** Where a ghost is. Its axes are unit vectors and square to each other. */
export interface GhostPose extends GhostShip {
  nose: Vec;
  up: Vec;
  right: Vec;
}

export const newPose = (): GhostPose => ({
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  nose: [0, 0, 1],
  up: [0, 1, 0],
  right: [1, 0, 0],
  thrusting: false,
  stalled: false,
  freeCam: false,
});

const { stepsPerSecond, stepsPerSample, position, speed, direction, stick } = UNITS;

/** Seconds become steps with this much to spare, so that a sum of many ticks lands on the step it means. */
const SPARE = 1e-6;

/** `seconds` before the start or after the end give the start or the end. `out` is filled and returned. */
export function poseAt(run: Readonly<Track>, seconds: number, out: GhostPose): GhostPose {
  const { track, steps } = run;
  const step = clamp(seconds * stepsPerSecond, 0, steps);
  const sample = Math.min(Math.floor(step / stepsPerSample + SPARE), samplesIn(steps) - 2);
  const from = sample * stepsPerSample;
  const span = Math.min(steps, from + stepsPerSample) - from;
  const f = clamp((step - from) / span, 0, 1);
  const a = sample * STRIDE;
  const b = a + STRIDE;
  const read = (i: number): number => lerp(track[a + i]!, track[b + i]!, f);

  const time = span / stepsPerSecond;
  out.x = along(track, a, 0, f, time);
  out.y = along(track, a, 1, f, time);
  out.z = along(track, a, 2, f, time);
  out.vx = read(3) / speed;
  out.vy = read(4) / speed;
  out.vz = read(5) / speed;
  for (let i = 0; i < 3; i++) {
    out.nose[i] = read(6 + i) / direction;
    out.up[i] = read(9 + i) / direction;
  }
  square(out);
  const flags = track[(f < 1 ? a : b) + STRIDE - 1]!;
  out.thrusting = (flags & FLAGS.thrusting) !== 0;
  out.stalled = (flags & FLAGS.stalled) !== 0;
  out.freeCam = (flags & FLAGS.freeCam) !== 0;
  return out;
}

/** A curve through two samples that leaves the one and meets the other with their velocities, cu. */
function along(track: ArrayLike<number>, a: number, axis: number, f: number, time: number): number {
  const b = a + STRIDE;
  const p = track[a + axis]! / position;
  const q = track[b + axis]! / position;
  const u = (track[a + axis + 3]! / speed) * time;
  const v = (track[b + axis + 3]! / speed) * time;
  const g = 1 - f;
  return g * g * ((1 + 2 * f) * p + f * u) + f * f * ((1 + 2 * g) * q - g * v);
}

/** Keeps the nose, turns the roof square to it, and finds the right wing: up x nose, as the model has it. */
function square({ nose, up, right }: GhostPose): void {
  unit(nose);
  const lean = up[0] * nose[0] + up[1] * nose[1] + up[2] * nose[2];
  for (let i = 0; i < 3; i++) up[i] = up[i]! - lean * nose[i]!;
  unit(up);
  right[0] = up[1] * nose[2] - up[2] * nose[1];
  right[1] = up[2] * nose[0] - up[0] * nose[2];
  right[2] = up[0] * nose[1] - up[1] * nose[0];
}

function unit(a: Vec): void {
  const size = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  for (let i = 0; i < 3; i++) a[i] = a[i]! / size;
}

/** What the pilot held at a moment, in the order of the run's `handNames`. `out` is filled and returned. */
export function handsAt(run: Readonly<GhostRun>, seconds: number, out: Held): Held {
  return handsOn(run, Math.floor(seconds * stepsPerSecond + SPARE), out);
}

/** What the pilot held during a step, counted from 0. */
export function handsOn(run: Readonly<GhostRun>, step: number, out: Held): Held {
  const { handsFrom, hands, handNames } = run;
  const { axes, buttons } = handNames;
  let low = 0;
  let high = handsFrom.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (handsFrom[middle]! <= step) low = middle;
    else high = middle - 1;
  }
  const entry = low * (axes.length + 1);
  out.axes.length = axes.length;
  out.buttons.length = buttons.length;
  for (let i = 0; i < axes.length; i++) out.axes[i] = hands[entry + i]! / stick;
  const down = hands[entry + axes.length]!;
  for (let i = 0; i < buttons.length; i++) out.buttons[i] = (down & (1 << i)) !== 0;
  return out;
}

/** What happened after `from` and up to `to`, s. Calls that follow on from each other give each event once. */
export function eventsBetween(run: Readonly<GhostRun>, from: number, to: number): GhostEvent[] {
  const after = Math.floor(from * stepsPerSecond + SPARE);
  const until = Math.floor(to * stepsPerSecond + SPARE);
  return run.events.filter(({ step }) => step > after && step <= until);
}
