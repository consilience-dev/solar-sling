import { describe, expect, it } from 'vitest';
import { pickNext, waysFrom } from './next';

const world = (id: number, x: number, y: number, isSpent = false) => ({ id, x, y, isSpent });
const ship = { x: 0, y: 0 };

describe('the world to go for next', () => {
  it('is the near one on the course, not a nearer one behind', () => {
    expect(pickNext(ship, 0, [world(1, 0, -30), world(2, 10, 90)], -1)).toBe(2);
  });
  it('is one to turn back for when there is none ahead', () => {
    expect(pickNext(ship, 0, [world(1, 0, -90)], -1)).toBe(1);
  });
  it('leaves out worlds that have paid', () => {
    expect(pickNext(ship, 0, [world(1, 0, 50, true), world(2, 0, 120)], -1)).toBe(2);
    expect(pickNext(ship, 0, [world(1, 0, 50, true)], -1)).toBe(-1);
  });
  it('keeps its choice when two are about as good', () => {
    const pair = [world(1, -20, 100), world(2, 20, 99)];
    expect(pickNext(ship, 0, pair, -1)).toBe(2);
    expect(pickNext(ship, 0, pair, 1)).toBe(1);
  });
});

describe('the ways out of a hold', () => {
  const gate = { x: 0, y: 300 };
  it('are the two nearest worlds that still pay', () => {
    const worlds = [world(1, 0, 200), world(2, 90, 0), world(3, 40, 0, true), world(4, -150, 0)];
    expect(waysFrom(ship, worlds, gate)).toEqual([2, 4]);
  });
  it('have the gate among them when it is near, or when nothing else is left', () => {
    expect(waysFrom(ship, [world(1, 0, 100), world(2, 0, 400)], gate)).toEqual([1, -1]);
    expect(waysFrom(ship, [world(1, 0, 100, true)], gate)).toEqual([-1]);
  });
});
