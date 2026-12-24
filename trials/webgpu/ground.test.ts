import { expect, it } from 'vitest';
import { tileTriangles } from '@/sim/ground';
import { inStrips } from './ground';

/** How many points a card works out that remembers the last `size` of them. */
function worked(list: Uint16Array, size: number): number {
  const last: number[] = [];
  let n = 0;
  for (const point of list)
    if (!last.includes(point)) {
      n++;
      last.push(point);
      if (last.length > size) last.shift();
    }
  return n;
}
const names = (list: Uint16Array) =>
  Array.from({ length: list.length / 3 }, (_, i) => list.slice(3 * i, 3 * i + 3).join()).sort();

it('keeps every triangle, and has a card work out far fewer points twice', () => {
  const rows = tileTriangles();
  const strips = inStrips(rows);
  expect(names(strips)).toEqual(names(rows));
  for (const size of [16, 32]) expect(worked(strips, size)).toBeLessThan(0.7 * worked(rows, size));
});
