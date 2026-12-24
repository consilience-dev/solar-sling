import { expect, it } from 'vitest';
import { fetchedMap } from '@/pieces';
import { fetchAllMaps } from '@/pieces/test-kit';
import { fetchNextStar, nextStarOf } from './next-star';

await fetchAllMaps();
const DEGREES = Math.PI / 180;

it('draws the Lighthouse as the incoming pilot sees it', () => {
  const leg = fetchedMap('lighthouse')!.build(1, {});
  const { chart, shell } = nextStarOf('The Lighthouse', leg)!;
  const [star, ...none] = chart.stars;
  expect(none).toEqual([]);
  expect(star).toMatchObject({ x: 0, y: 0, radius: 240 / shell.radius });
  expect(star!.light).toBeCloseTo(300 / shell.radius, 9);
  // The star is not one of the rocks.
  expect(chart.rocks.length).toBeGreaterThan(4);
  // One disc, tipped open, so that its turning can be seen: one way in front, the other way behind.
  expect(chart.discs.length).toBe(1);
  const [disc] = chart.discs;
  expect(disc!.short / disc!.long).toBeCloseTo(0.36, 2);
  const along = (isFar: boolean) =>
    chart.flows
      // Those of the disc come last. At its ends they point across it.
      .slice(-10)
      .filter((f) => f.isFar === isFar && Math.hypot(f.x, f.y) < 0.6)
      .map(({ turn }) => Math.sign(Math.cos((turn - disc!.turned) * DEGREES)));
  expect(new Set(along(false)).size).toBe(1);
  expect(new Set(along(true)).size).toBe(1);
  expect(along(true)[0]).toBe(-along(false)[0]!);
  // The four sides are named, and the computer goes in with the gas.
  expect(chart.sides.map(({ text }) => text).sort()).toEqual([
    'against the gas',
    'clear space',
    'clear space',
    'with the gas',
  ]);
  const goes = chart.sides.find(({ text }) => text === 'with the gas')!;
  expect(goes.x * shell.own.right + goes.y * shell.own.up).toBeGreaterThan(0);
});

it('draws the Pair with both stars, and names only what is beside the ring', async () => {
  const { chart, shell } = await fetchNextStar();
  expect(chart.stars.length).toBe(2);
  const [large, small] = chart.stars.toSorted((a, b) => b.radius - a.radius);
  expect(Math.hypot(large!.x, large!.y)).toBeLessThan(0.35);
  // Far to the left.
  expect(small!.x).toBeLessThan(-2);
  // The net behind the gate is not on the chart.
  expect(chart.discs.length).toBe(1);
  const [goes, ...clear] = chart.sides;
  expect(goes!.text).toBe('with the gas');
  expect(goes!.x * shell.own.right + goes!.y * shell.own.up).toBeGreaterThan(0.9);
  expect(clear.map(({ text }) => text)).toEqual(['clear space', 'clear space', 'clear space']);
});
