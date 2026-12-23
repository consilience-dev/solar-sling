import { expect, it } from 'vitest';
import type { Vec3 } from '@/contracts/math';
import { makeRng } from '@/core/prng';
import { distanceToSegment, mix, segmentDistance } from './lines';

it('finds the shortest distance between two segments', () => {
  const rng = makeRng(5);
  const point = (): Vec3 => ({
    x: rng.range(-9, 9),
    y: rng.range(-9, 9),
    z: rng.range(-9, 9),
  });
  const steps = 2000;
  for (let i = 0; i < 200; i++) {
    const [a, b, p, q] = [point(), point(), point(), point()];
    let sampled = Infinity;
    for (let k = 0; k <= steps; k++) {
      sampled = Math.min(sampled, distanceToSegment(a, b, mix(p, q, k / steps)));
    }
    // Samples can only be further away than the nearest point, and only a little.
    const found = segmentDistance(a, b, p, q);
    expect(found).toBeLessThan(sampled + 1e-3);
    expect(found).toBeGreaterThan(sampled - 0.02);
  }
});
