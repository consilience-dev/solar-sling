import { expect, it } from 'vitest';
import { besideFace } from './beside.js';

const EYE = { x: -26, y: 161, z: 122 };

// A scrap far out in the hall that his pane mirrors right over his face, and the same one far to the side.
it('knows which floating scraps his glass would mirror over his face', () => {
  const over = (x: number, y: number) => {
    // From the camera to a place beside his face, and on to the mirrored hall 900 cm before the pane.
    const along = (EYE.z - (2 * 47 - 947)) / (EYE.z - 15);
    return { x: EYE.x + (x - EYE.x) * along, y: EYE.y + (y - EYE.y) * along, z: 947 };
  };
  expect(besideFace(over(0, 158), EYE)).toBeCloseTo(0, 5);
  expect(besideFace(over(10, 140), EYE)).toBeLessThan(1);
  expect(besideFace(over(-60, 158), EYE)).toBeGreaterThan(1.2);
});
