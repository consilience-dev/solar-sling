/** Test helpers for the systems around dead stars: generated stages flown in the real Transit sim. */
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { ArchetypeId } from '@/contracts/galaxy';
import type { HazardSpec, SystemSpec } from '@/contracts/system';
import type { TransitInput, TransitState } from '@/contracts/transit';
import { transitSim } from '@/sim/transit';
import { generateSystem } from './index';
import { parEntryW } from './kit';
import { plainRun } from './kit-g5';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';
import type { GenParams } from './types';

const MAX_TICKS = 40_000;
const TIERS = [0.15, 0.4, 0.65, 0.9];

export interface Sample {
  seed: number;
  spec: SystemSpec;
  p: GenParams;
  /** Par rapidity on entry. */
  w: number;
}

/** Systems for the first `count` seeds, spread over the tiers where these archetypes appear. */
export function samples(id: ArchetypeId, count: number): Sample[] {
  return Array.from({ length: count }, (_, seed) => {
    const node = sampleNode(id, seed, TIERS[seed % TIERS.length]);
    const p = sampleParams(node);
    return { seed, spec: generateSystem(node, SAMPLE_CONTEXT), p, w: parEntryW(p) };
  });
}

export function launch(spec: SystemSpec, lane: number, w: number): TransitState {
  const { ship, run } = DEFAULT_BALANCE;
  return transitSim.create(spec, { lane, w }, ship, { ...run.start }, DEFAULT_BALANCE);
}

const NO_INPUT: TransitInput = { anchor: false, steer: 0, boost: false };
export const HOLD: TransitInput = { anchor: true, steer: 0, boost: false };

export function coast(s: TransitState): TransitState {
  for (let i = 0; i < MAX_TICKS && !s.outcome; i++) transitSim.step(s, NO_INPUT);
  return s;
}

export interface Fairness {
  /** Share of systems that a ship crosses unharmed in the default lane without any input. */
  untouched: number;
  /** Share of runs with one plain swing, over all three lanes, that leave the system alive. */
  oneSwing: number;
}

export function fairness(of: Sample[], defaultLane: (s: Sample) => number): Fairness {
  let untouched = 0;
  let alive = 0;
  for (const sample of of) {
    const { spec } = sample;
    const drift = plainRun(spec, sample.p, defaultLane(sample), false);
    if (drift.outcome === 'exited' && drift.damageTaken === 0) untouched++;
    for (const lane of [0, 1, 2])
      if (plainRun(spec, sample.p, lane, true).outcome === 'exited') alive++;
  }
  return { untouched: untouched / of.length, oneSwing: alive / (3 * of.length) };
}

export const hazardsOf = <K extends HazardSpec['kind']>(
  spec: SystemSpec,
  kind: K,
): Extract<HazardSpec, { kind: K }>[] =>
  spec.hazards.filter((h): h is Extract<HazardSpec, { kind: K }> => h.kind === kind);
