import { describe, expect, it } from 'vitest';
import { ARCHETYPE_IDS } from '@/contracts/galaxy';
import { ARCHETYPES, systemProblems } from './index';
import { sampleNode, sampleParams } from './testing';

// A file of its own, so that CI can run it beside the other slow tests of the generators.
/**
 * Chains have up to 14 bodies, and some kinds fly test runs through every layout. That takes up to 25 s alone
 * and twice as long on CI, where other test files share the CPU.
 */
const SEEDS_TIMEOUT_MS = 90_000;

describe.each(ARCHETYPE_IDS)('%s', (id) => {
  it(
    'has a valid fallback at every tier and for extreme par gains',
    () => {
      for (const tier of [0, 0.25, 0.5, 0.75, 1]) {
        for (const boostFactor of [0, 1, 3]) {
          for (let seed = 0; seed < 30; seed++) {
            const node = { ...sampleNode(id, seed, tier), boostFactor };
            const p = sampleParams(node);
            expect(systemProblems(ARCHETYPES[id].fallback(p), p), `tier ${tier}`).toEqual([]);
          }
        }
      }
    },
    SEEDS_TIMEOUT_MS,
  );
});
