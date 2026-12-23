/** Helpers for the binary black hole. */
import type { FieldSpec, OrbitSpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { atan2, cos, hypot, sinh, TAU, tanh } from '@/core';
import { type Draft, parEntryW } from './kit';
import { addPickup, type HarvestArc } from './pickups';
import { TABLES } from './tables';
import type { GenParams } from './types';

const TUNING = {
  /** Steps of the straight flight used to measure how hard ripples push. */
  rippleSteps: 160,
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
