import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { courseFor, isPastEdge, ringWorth } from './adapter';

describe('courses', () => {
  it('come as a gentle ring map, a full one, the belts, and then new ring maps', () => {
    const rings = [1, 2, 3, 4, 5].map((n) => courseFor(n, 1).gates.length);
    expect(rings).toEqual([6, 6, 3, 6, 6]);
    expect(courseFor(4, 1).gates[0]).not.toEqual(courseFor(5, 1).gates[0]);
  });

  it('give about the same speed in all, however many rings they have', () => {
    for (const number of [1, 3]) {
      const leg = courseFor(number, 1);
      const sum = ringWorth(leg) * leg.gates.length;
      expect(sum).toBeGreaterThanOrEqual(0.45 - 1e-9);
      expect(sum).toBeLessThan(0.5);
    }
  });

  it('have edges, by their bounds or round their axis', () => {
    for (const number of [1, 3]) {
      const s = momentum.createFlight(courseFor(number, 1), 0.8);
      expect(isPastEdge(s)).toBe(false);
      s.x = 5000;
      expect(isPastEdge(s)).toBe(true);
      s.x = 0;
      s.z = -5000;
      expect(isPastEdge(s)).toBe(true);
    }
  });
});
