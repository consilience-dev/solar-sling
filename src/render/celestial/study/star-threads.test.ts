import { expect, test } from 'vitest';
import { slices } from './star-threads';

test('the threads are painted from coarse to fine, so that a star can be shown early', () => {
  const levels = slices(11).map(({ level }) => level);
  expect(levels).toEqual([...levels].sort((a, b) => b - a));
  expect(levels[0]).toBe(10);
});

test('every level of every side is painted, and none twice', () => {
  const all = slices(4);
  expect(new Set(all.map((s) => JSON.stringify(s))).size).toBe(all.length);
  for (let level = 0; level < 4; level++)
    expect(new Set(all.filter((s) => s.level === level).map(({ side }) => side)).size).toBe(6);
});
