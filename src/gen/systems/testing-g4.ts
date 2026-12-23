/** Shared by the tests of the giant, dwarf, disc and triple systems. */
import { expect } from 'vitest';
import type { ArchetypeId } from '@/contracts/galaxy';
import type { ResourceKind } from '@/contracts/run';
import type { BodySpec, FieldSpec, HazardSpec, PickupSpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { atanh, sinh, tanh } from '@/core';
import { generateSystem } from './index';
import { parEntryW } from './kit';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';

export const still = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
export const TIERS = [0, 0.35, 0.7, 1];
export interface Sample {
  spec: SystemSpec;
  tier: number;
  seed: number;
}
export const many = (id: ArchetypeId, count = 120): Sample[] =>
  Array.from({ length: count }, (_, seed) => {
    const tier = TIERS[seed % TIERS.length]!;
    return { seed, tier, spec: generateSystem(sampleNode(id, seed, tier), SAMPLE_CONTEXT) };
  });
export const field = <K extends FieldSpec['kind']>(s: SystemSpec, kind: K) =>
  s.fields.filter((f): f is Extract<FieldSpec, { kind: K }> => f.kind === kind);
export const hazard = <K extends HazardSpec['kind']>(s: SystemSpec, kind: K) =>
  s.hazards.filter((h): h is Extract<HazardSpec, { kind: K }> => h.kind === kind);
/** Pickups grouped into the circles they lie on, around one body. */
export function circles(s: SystemSpec, body: BodySpec, kind: ResourceKind) {
  const found = new Map<number, PickupSpec[]>();
  for (const k of s.pickups) {
    if (k.body === body.id && k.kind === kind) found.set(k.r, [...(found.get(k.r) ?? []), k]);
  }
  return [...found.values()].sort((a, b) => a[0]!.r - b[0]!.r);
}
export const worth = (list: PickupSpec[]) => list.reduce((sum, k) => sum + k.amount, 0);
/** The arc ends in a snack pod, and sweeping all of it at par speed heats a ship up but does not burn it. */
export function expectDare(
  s: SystemSpec,
  star: BodySpec,
  arc: PickupSpec[],
  tier: number,
  note: string,
) {
  const { r, angle0 } = arc[0]!;
  const pod = s.pickups.find((k) => k.kind === 'snacks' && k.body === star.id)!;
  expect(pod.r, note).toBe(r);
  const speed = C_SU * tanh(parEntryW(sampleParams(sampleNode('redGiant', 0, tier))));
  const { radius, rate } = star.heat!;
  const perSecond = (rate * (radius - r)) / (radius - star.radius);
  const cooked = (perSecond * r * Math.abs(pod.angle0 - angle0)) / speed;
  expect(cooked, note).toBeGreaterThan(0.25);
  expect(cooked, note).toBeLessThan(0.9);
}
export const planets = (s: SystemSpec) => s.bodies.filter((b) => b.kind === 'planet');
export const share = (list: Sample[], of: (s: Sample) => boolean) =>
  list.filter(of).length / list.length;

/** Rapidity lost by a ship at par that flies `length` su against a push or through drag. */
export function flightCost(
  tier: number,
  length: number,
  slowing: (x: number, p: number) => number,
) {
  const w0 = parEntryW(sampleParams(sampleNode('redGiant', 0, tier)));
  let p = sinh(w0);
  const steps = 2000;
  for (let i = 0; i < steps; i++) {
    const beta = p / Math.sqrt(1 + p * p);
    p -= (slowing(((i + 0.5) * length) / steps, p) * length) / steps / (C_SU * beta);
  }
  return w0 - atanh(p / Math.sqrt(1 + p * p));
}
