import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { courseFor } from './adapter';
import { isTooLate } from './approach';

const ring = { x: 0, y: 0, z: 0, radius: 60 };

/** A ship so far in front of the ring and aside of it, flying along z. */
function ship(z: number, x: number, vz: number, vx = 0) {
  const s = momentum.createFlight({ ...courseFor(2, 1), rocks: [] }, 0.8);
  return Object.assign(s, { x, y: 0, z: -z, vx, vy: 0, vz });
}

describe('too late for the engine', () => {
  it('is not said while the ship is on its way through, or far off, or could still make it', () => {
    expect(isTooLate(ship(400, 0, 200), ring)).toBe(false);
    expect(isTooLate(ship(2000, 150, 200), ring)).toBe(false);
    expect(isTooLate(ship(400, 100, 160), ring)).toBe(false);
  });

  it('is said when the same miss comes too fast or too near', () => {
    expect(isTooLate(ship(400, 100, 400), ring)).toBe(true);
    expect(isTooLate(ship(120, 100, 160), ring)).toBe(true);
    // A quarter of the thrust is enough for less.
    expect(isTooLate(ship(300, 100, 160), ring)).toBe(false);
    expect(isTooLate(Object.assign(ship(300, 100, 160), { isDry: true }), ring)).toBe(true);
  });

  it('is not said of a ring behind, one beside the way, or to a ship that hangs still', () => {
    expect(isTooLate(ship(-100, 100, 400), ring)).toBe(false);
    expect(isTooLate(ship(100, 400, 300), ring)).toBe(false);
    expect(isTooLate(ship(100, 80, 10), ring)).toBe(false);
  });

  it('knows a ring that faces another way', () => {
    const across = { ...ring, normal: [1, 0, 0] as momentum.Dir };
    const s = Object.assign(ship(0, -200, 0, 400), { z: 90 });
    expect(isTooLate(s, across)).toBe(true);
    expect(isTooLate(Object.assign(s, { z: 20 }), across)).toBe(false);
  });

  it('is right about it: full thrust sideways from then on does miss, and from a moment before does not', () => {
    const passes = (z: number): boolean => {
      const s = ship(z, 100, 300);
      s.nose = [-1, 0, 0];
      s.up = [0, 1, 0];
      s.right = [0, 0, 1];
      const push = { ...momentum.idle(), thrust: true };
      // The nose is already round, so the time to turn it is flown first.
      for (let t = 0; t < 0.45 * 120; t++) momentum.stepFlight(s, momentum.idle(), 1 / 120);
      while (s.z < 0) momentum.stepFlight(s, push, 1 / 120);
      return Math.abs(s.x) < 60;
    };
    let z = 900;
    while (!isTooLate(ship(z, 100, 300), ring)) z -= 1;
    expect(passes(z - 15)).toBe(false);
    expect(passes(z + 25)).toBe(true);
  });
});
