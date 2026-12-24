import { expect, it } from 'vitest';
import { crossing } from '@/sim';
import { lookAtStar } from './approaching';
import { NEXT_SHELL } from './next-star';

const c = crossing.planCrossing(4.2, 1);
const at = (left: number) => crossing.crossingAt(c, c.aboard - left);
const arriving = (right: number, up = 0) => ({
  ...crossing.newApproach(NEXT_SHELL),
  mark: { right, up },
});

it('turns the camera to a star that would be out of the picture, and leaves it to the pilot otherwise', () => {
  const still = [0, 0] as const;
  expect(lookAtStar(arriving(1), at(2), still)).toBe(still);
  // From the right of the star it is seen on the left.
  expect(lookAtStar(arriving(1), at(0), still)[0]).toBeCloseTo(-0.71, 2);
  expect(lookAtStar(arriving(-1), at(0), still)[0]).toBeCloseTo(0.71, 2);
  expect(lookAtStar(arriving(0.2), at(0), still)[0]).toBeCloseTo(0, 9);
  // From below it is high, and the stick pushed forward, below 0, looks up.
  expect(lookAtStar(arriving(0, -0.8), at(0), still)[1]).toBeLessThan(-0.3);
  // Far to one side and a little below, a tilt would take the star out of the picture at the bottom.
  expect(lookAtStar(arriving(0.98, -0.2), at(0), still)[1]).toBeCloseTo(0, 9);
  const held = [0.4, 0] as const;
  expect(lookAtStar(arriving(1), at(0), held)).toBe(held);
});
