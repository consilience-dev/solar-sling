import { expect, it } from 'vitest';
import { pictureWords } from './picture-sign';

it('says how much of the screen is really drawn, and when the machine could not keep up', () => {
  const screen = { width: 2880, height: 1800 };
  const world = { width: 1440, height: 900 };
  expect(pictureWords({ tier: 'high', isLowered: false, world, screen }, 59.8)).toBe(
    'Picture high: 1440 × 900 of 2880 × 1800 pixels, 25% · 60 fps',
  );
  expect(pictureWords({ tier: 'medium', isLowered: true, world, screen }, 41)).toContain(
    'medium (lowered to keep up)',
  );
});
