import { describe, expect, it } from 'vitest';
import { ARCHETYPE_IDS } from '@/contracts/galaxy';
import { generateSystem, systemProblems } from './index';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';

// A file of its own, so that CI can run it beside the other slow tests of the generators.
const SEEDS = 300;
/**
 * Chains have up to 14 bodies, and some kinds fly test runs through every layout. That takes up to 25 s alone
 * and twice as long on CI, where other test files share the CPU.
 */
const SEEDS_TIMEOUT_MS = 90_000;
const TIERS = [0, 0.35, 0.7, 1];

describe.each(ARCHETYPE_IDS)('%s', (id) => {
  it(
    `gives a valid system for ${SEEDS} seeds`,
    () => {
      for (let seed = 0; seed < SEEDS; seed++) {
        const node = sampleNode(id, seed, TIERS[seed % TIERS.length]);
        const spec = generateSystem(node, SAMPLE_CONTEXT);
        expect(systemProblems(spec, sampleParams(node)), `seed ${seed}`).toEqual([]);
        expect(spec.archetype).toBe(id);
        expect(spec.nodeId).toBe(node.id);
      }
    },
    SEEDS_TIMEOUT_MS,
  );
});
