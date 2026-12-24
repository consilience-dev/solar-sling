import { expect, it } from 'vitest';
import { fetchNextStar, NEXT_SHELL } from './next-star';

it('draws the Lighthouse as the incoming pilot sees it', async () => {
  const chart = await fetchNextStar();
  expect(chart.star).toEqual({ x: 0, y: 0, radius: 240 / 1450 });
  expect(chart.light).toBeCloseTo(300 / 1450, 9);
  // The gate is to the right and high, and wider out than the shell.
  expect(chart.gate!.x).toBeCloseTo(2050 / 1450, 9);
  expect(chart.gate!.y).toBeCloseTo(800 / 1450, 9);
  // The computer's own mark is in the gas.
  const { own } = NEXT_SHELL;
  const [road] = chart.roads;
  expect(road!.line[0]!.x).toBeCloseTo(own.right, 9);
  expect(road!.line[0]!.y).toBeCloseTo(own.up, 9);
  // The star is not one of the rocks, and the whirlpool is seen from its edge, high on the right.
  expect(chart.rocks.length).toBeGreaterThan(4);
  expect(chart.rocks.every(({ x, y }) => Math.hypot(x, y) > 0.1)).toBe(true);
  const [disc] = chart.discs;
  expect(disc!.turned).toBeCloseTo(20, 0);
  expect(disc!.short).toBeLessThan(0.1 * disc!.long);
});
