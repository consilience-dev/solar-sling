import { expect, it } from 'vitest';
import { PLACE } from './place';
import { makeRelief } from './relief';

it('turns heights into slopes to the east and to the north', () => {
  const step = 0.01;
  const wide = (step * PLACE.radius * Math.PI) / 180;
  // Rises by a quarter to the east and falls by a ninth to the north, on the equator.
  const [columns, rows] = [8, 5];
  const heights = new Int16Array(columns * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) heights[j * columns + i] = wide * (i / 4 + j / 9);
  const { data } = makeRelief({
    ...{ west: 0, north: 0.02, step, columns, rows, heights, unit: 1 },
  });
  const slope = (b: number) => Math.sign(b - 127.5) * ((b - 127.5) / 127.5) ** 2;
  const at = 2 * (2 * columns + 3);
  expect(slope(data[at]!)).toBeCloseTo(0.25, 1);
  expect(slope(data[at + 1]!)).toBeCloseTo(-0.111, 1);
});
