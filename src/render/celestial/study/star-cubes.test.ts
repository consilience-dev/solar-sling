import { expect, test } from 'vitest';
import { moments } from './star-cubes';

test('a set of the star is only painted anew while it is unseen', () => {
  // Weight of the set with an even moment, along the time.
  const even = (t: number) => {
    const { first, share } = moments(t);
    return first % 2 === 0 ? 1 - share : share;
  };
  for (let t = 0; t < 200; t += 0.01) {
    expect(Math.abs(even(t + 0.01) - even(t))).toBeLessThan(0.005);
    // The second of the two is another one than before: it must not be seen yet.
    if (moments(t + 0.01).second !== moments(t).second) expect(moments(t + 0.01).share).toBe(0);
  }
});
