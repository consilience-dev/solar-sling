import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts';
import { map } from '@/sim';
import { bodyOf, lapsOf, turned } from '.';
import { driftIn } from './gas';

describe.each([640, 490])('the gas of a star with its rim at %i', (rim) => {
  const w = map.fedStar({
    ...{ x: 0, y: 0, z: 0, normal: [0, 1, 0], radius: 240, mass: 147 * 240 * 240 },
    ...{ tesla: 10, rim, spin: 45, outer: 3600, slim: 40, middle: 2e-3, haze: 1e-10 },
  });
  const deep = map.thickUpTo(w);

  it('is drawn where a ship is stopped, and never reaches further into the bowl than a hull would notice', () => {
    for (const [wide, high] of bodyOf(w)) {
      const true1 = deep * map.thicknessOf(w, Math.max(wide, w.rim));
      expect(Math.abs(high)).toBeLessThanOrEqual(true1 + 1e-6);
      if (wide >= w.rim && wide < 0.8 * w.outer) expect(Math.abs(high)).toBeCloseTo(true1, 6);
      expect(wide).toBeGreaterThan(w.rim - 12);
    }
  });

  it('goes round at each place as fast as the gas that carries a ship', () => {
    const laps = lapsOf(w);
    for (const wide of [w.rim, 2 * w.rim, 4 * w.rim]) {
      // A thread that is here now was a little further out before, and its angle goes with that of its ring.
      const angle = (t: number) => laps * ((wide / w.rim) * Math.exp(-driftIn(t))) ** -1.5;
      const turn = (angle(DT) - angle(0)) / DT;
      expect(turn * wide).toBeCloseTo(Math.sqrt(w.mass / wide), 0);
    }
  });
});

it('turns a profile round the axis without a gap', () => {
  const made = turned(
    [
      [
        [1, 0, 0, 0],
        [2, 1, 1, 0],
      ],
    ],
    8,
  );
  const at = made.getAttribute('position');
  expect(at.count).toBe(18);
  expect(at.getX(8)).toBeCloseTo(at.getX(0));
  expect(made.getIndex()!.count).toBe(8 * 6);
});
