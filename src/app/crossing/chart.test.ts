import { expect, it } from 'vitest';
import { fetchedMap } from '@/pieces';
import { fetchAllMaps } from '@/pieces/test-kit';
import { fetchNextStar, nextStarOf } from './next-star';

await fetchAllMaps();

it('draws the Lighthouse as the incoming pilot sees it', async () => {
  const { chart, shell } = await fetchNextStar();
  expect(shell.radius).toBe(650);
  expect(Math.hypot(shell.own.right, shell.own.up) * 650).toBeCloseTo(380, 0);
  const [star, ...none] = chart.stars;
  expect(none).toEqual([]);
  expect(star).toMatchObject({ x: 0, y: 0, radius: 240 / 650 });
  expect(star!.light).toBeCloseTo(300 / 650, 9);
  // The star is not one of the rocks.
  expect(chart.rocks.length).toBeGreaterThan(4);
  // The gate lies to the side, so the sides differ in how far the ship has to turn.
  const { gate } = chart;
  const beside = (text: string) => {
    const { x, y } = chart.sides.find((side) => side.text === text)!;
    return (x * gate!.x + y * gate!.y) / Math.hypot(gate!.x, gate!.y);
  };
  expect(chart.sides.length).toBe(2);
  expect(beside('long turn')).toBeCloseTo(1, 9);
  expect(beside('short turn')).toBeCloseTo(-1, 9);
  // The computer goes in on the short one.
  const short = chart.sides.find(({ text }) => text === 'short turn')!;
  expect(short.x * shell.own.right + short.y * shell.own.up).toBeGreaterThan(0);
});

it('draws the Pair with both stars, and has no words for its sides', () => {
  const leg = fetchedMap('pair')!.build(1, {});
  const { chart } = nextStarOf('The Pair', leg)!;
  expect(chart.stars.length).toBe(2);
  const [large, small] = chart.stars.toSorted((a, b) => b.radius - a.radius);
  expect(Math.hypot(large!.x, large!.y)).toBeLessThan(0.4);
  // The large one is made of several balls, and none of them is a rock to the pilot.
  expect(leg.rocks.some((rock) => rock.of !== undefined)).toBe(true);
  expect(chart.rocks.length).toBe(leg.rocks.filter((rock) => rock.of === undefined).length - 2);
  // Far behind the large one, and to the left of its middle.
  expect(small!.x).toBeLessThan(large!.x - small!.radius);
  // Its gate is behind the large star.
  expect(chart.sides).toEqual([]);
  expect(chart.flows.length).toBeGreaterThan(2);
});
