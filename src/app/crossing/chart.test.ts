import { expect, it } from 'vitest';
import { fetchMap } from '@/pieces';
import type { crossing } from '@/sim';
import { fetchNextStar, NEXT_SHELL } from './next-star';

it('has the place to arrive that the map gives', async () => {
  const leg = (await fetchMap('lighthouse')).build(1, {}) as { arrival?: crossing.ArrivalShell };
  expect(leg.arrival).toMatchObject(NEXT_SHELL);
});

it('draws the Lighthouse as the incoming pilot sees it', async () => {
  const chart = await fetchNextStar();
  expect(chart.star).toEqual({ x: 0, y: 0, radius: 240 / 650 });
  expect(chart.light).toBeCloseTo(300 / 650, 9);
  // The gate is to the right and high, and far beyond the disc.
  expect(chart.gate!.x).toBeCloseTo(1259 / 650, 9);
  expect(chart.gate!.y).toBeCloseTo(458 / 650, 9);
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
  // The road of gas runs to the gate behind it, on one line, and is not the whirlpool's.
  const { gate } = chart;
  const isOnRoad = ({ x, y }: { x: number; y: number }) =>
    Math.abs(x * gate!.y - y * gate!.x) / Math.hypot(gate!.x, gate!.y) < 0.05;
  const across = (isFar: boolean) =>
    chart.flows
      .filter((f) => f.isFar === isFar && Math.hypot(f.x, f.y) < 0.7 && !isOnRoad(f))
      .map(({ turn }) => Math.sign(Math.cos((turn * Math.PI) / 180)));
  expect(across(false).length).toBeGreaterThan(0);
  expect(new Set(across(false))).toEqual(new Set([-1]));
  expect(new Set(across(true))).toEqual(new Set([1]));
  // The four sides are named: the gas comes toward the pilot on one limb and goes the ship's way on the other.
  const named = Object.fromEntries(chart.sides.map(({ x, y, text }) => [text, [x, y]]));
  expect(chart.sides.map(({ text }) => text).sort()).toEqual([
    'against the gas',
    'clear space',
    'clear space',
    'with the gas',
  ]);
  for (const { x, y } of chart.sides) expect(Math.hypot(x, y)).toBeCloseTo(1, 1);
  expect(Math.sign(named['with the gas']![0]!)).toBe(Math.sign(own.right));
  // Neither the ring nor the computer's own mark is within the star's bright line.
  expect(chart.light).toBeLessThan(1);
  expect(Math.hypot(own.right, own.up)).toBeGreaterThan(chart.light);
  // The plume goes to the gate.
  const toGate = Math.atan2(chart.gate!.y, chart.gate!.x) * (180 / Math.PI);
  expect(chart.flows.some((f) => f.x > 1.3 && Math.abs(f.turn - toGate) < 10)).toBe(true);
});
