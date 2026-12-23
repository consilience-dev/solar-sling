import { describe, expect, it } from 'vitest';
import { generateLeg } from './index';
import { balance, cases } from './testing';

describe('generateLeg speed', () => {
  it('makes 100 legs quickly', () => {
    // The budget is 150 ms on a quiet machine. The limit leaves room for a busy CI runner.
    const limit = 450;
    const batch = cases.slice(0, 100);
    let best = Infinity;
    for (let round = 0; round < 5; round++) {
      const start = performance.now();
      for (const { map, node } of batch) generateLeg(map, node, { balance });
      best = Math.min(best, performance.now() - start);
    }
    console.log(`100 legs in ${best.toFixed(0)} ms`);
    expect(best).toBeLessThan(limit);
  });
});
