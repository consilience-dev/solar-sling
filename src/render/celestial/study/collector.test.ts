import { expect, test } from 'vitest';
import { cells } from './collector';
import { phase } from './places/drink.place';

test('the shell has twelve five-sided places, and each edge lies between two cells', () => {
  const { seats, edges } = cells(3);
  expect(seats).toHaveLength(10 * 3 ** 2 + 2);
  expect(seats.filter(({ isFive }) => isFive)).toHaveLength(12);
  expect(edges.every((ends) => ends.length === 2)).toBe(true);
  expect(seats.every(({ size }) => size > 0)).toBe(true);
});

test('a round begins and ends with the shell back in the ship, and only an open one drinks', () => {
  for (const t of [0, 29.9]) expect(phase(t)).toMatchObject({ out: 0, open: 0, drink: 0 });
  for (let t = 0; t < 30; t += 0.25) {
    const { out, open, drink, charge } = phase(t);
    for (const k of [out, open, drink, charge]) {
      expect(k).toBeGreaterThanOrEqual(-1e-9);
      expect(k).toBeLessThanOrEqual(1 + 1e-9);
    }
    if (drink > 0.02) expect(open).toBeGreaterThan(0.9);
  }
});
