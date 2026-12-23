import { describe, expect, it } from 'vitest';
import { type Box, pickNext } from './nav';

const box = (x: number, y: number, width = 100, height = 40): Box => ({ x, y, width, height });

describe('pickNext', () => {
  // 0 1
  // 2 (wide)
  // 3 4
  const grid = [box(0, 0), box(120, 0), box(0, 60, 220), box(0, 120), box(120, 120)];

  it('moves to the neighbour in each direction', () => {
    expect(pickNext(grid, 0, 'right')).toBe(1);
    expect(pickNext(grid, 1, 'left')).toBe(0);
    expect(pickNext(grid, 0, 'down')).toBe(2);
    expect(pickNext(grid, 4, 'up')).toBe(2);
  });
  it('stops at the edges', () => {
    expect(pickNext(grid, 0, 'up')).toBe(-1);
    expect(pickNext(grid, 1, 'right')).toBe(-1);
  });
  it('prefers staying in the same column over a closer diagonal', () => {
    expect(pickNext([box(0, 0), box(300, 50), box(0, 90)], 0, 'down')).toBe(2);
  });
});
