import { describe, expect, it } from 'vitest';
import { bowAt, LEVELS } from './trip';

describe('the sky near light speed, by speed', () => {
  it('is the two pictures of the look at their speeds', () => {
    const [cloud, black] = [bowAt(LEVELS.cloud), bowAt(LEVELS.black)];
    expect(cloud.ring).toBeCloseTo(0.52, 2);
    expect(cloud.cloud).toBeGreaterThan(0.95);
    expect(black.ring).toBeCloseTo(0.36, 2);
    expect(black.cloud).toBeLessThan(0.15);
  });

  it('leaves the sky at rest alone', () => {
    expect(bowAt(0)).toMatchObject({ stretch: 1, cover: 0, rainbow: 0, bubble: 0, cloud: 0 });
  });

  it('draws the ring in without a jump as the ship speeds up', () => {
    const step = 0.02;
    for (let level = 0; level < 5; level += step) {
      const [a, b] = [bowAt(level), bowAt(level + step)];
      expect(b.ring).toBeLessThan(a.ring);
      for (const k of ['cover', 'rainbow', 'bubble', 'cloud'] as const)
        expect(Math.abs(b[k] - a[k])).toBeLessThan(0.06);
    }
  });
});
