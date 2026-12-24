import { expect, it } from 'vitest';
import { fetchNextStar, NEXT_SHELL } from './next-star';

it('draws the Lighthouse as the incoming pilot sees it', async () => {
  const chart = await fetchNextStar();
  expect(chart.star).toEqual({ x: 0, y: 0, radius: 240 / 400 });
  expect(chart.light).toBeCloseTo(300 / 400, 9);
  // The gate is to the right and high, and far beyond the disc.
  expect(chart.gate!.x).toBeCloseTo(2050 / 400, 9);
  expect(chart.gate!.y).toBeCloseTo(800 / 400, 9);
  // The computer's own mark is on the side of the gas.
  const { own } = NEXT_SHELL;
  const { x, y } = chart.roads[0]!.line[0]!;
  expect(Math.atan2(own.up, own.right)).toBeCloseTo(Math.atan2(y, x), 1);
  // The star is not one of the rocks, and the whirlpool is seen from its edge, high on the right.
  expect(chart.rocks.length).toBeGreaterThan(4);
  expect(chart.rocks.every(({ x, y }) => Math.hypot(x, y) > 0.1)).toBe(true);
  const [disc] = chart.discs;
  expect(disc!.turned).toBeCloseTo(20, 0);
  // It is tipped open, so that its turning can be seen: low and to the left in front, high and to the right behind.
  expect(disc!.short / disc!.long).toBeCloseTo(0.36, 2);
  const across = (isFar: boolean) =>
    chart.flows
      .filter((f) => f.isFar === isFar && Math.hypot(f.x, f.y) < 0.7)
      .map(({ turn }) => Math.sign(Math.cos((turn * Math.PI) / 180)));
  expect(across(false).length).toBeGreaterThan(0);
  expect(new Set(across(false))).toEqual(new Set([-1]));
  expect(new Set(across(true))).toEqual(new Set([1]));
  // The plume goes to the gate.
  const toGate = Math.atan2(chart.gate!.y, chart.gate!.x) * (180 / Math.PI);
  expect(chart.flows.some((f) => f.x > 1.3 && Math.abs(f.turn - toGate) < 10)).toBe(true);
});
