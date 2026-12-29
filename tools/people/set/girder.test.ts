import { describe, expect, it } from 'vitest';
import { outline } from './girder.js';

type Point = [number, number, number, number];

describe('the outline of the cut girder', () => {
  const ring = outline() as [Point, ...Point[]];

  it('is closed and has no gaps, so that the skin of the steel has no holes', () => {
    expect(ring.at(-1)?.map((v) => v + 0)).toEqual(ring[0].map((v) => v + 0));
    const steps = ring.slice(1).map((q, i) => {
      const [, , y, z] = ring[i] as Point;
      return Math.hypot(q[2] - y, q[3] - z);
    });
    expect(Math.min(...steps)).toBeGreaterThan(0.2);
    expect(Math.max(...steps)).toBeLessThan(1.5);
  });

  it('is the same on both sides and above as below', () => {
    const at = new Set(ring.map((q) => `${q[2].toFixed(3)} ${Math.abs(q[3]).toFixed(3)}`));
    for (const q of ring) {
      const other = `${(-q[2]).toFixed(3)} ${Math.abs(q[3]).toFixed(3)}`.replace(
        /^-0\.000/,
        '0.000',
      );
      expect(at.has(other) || at.has(`-${other}`)).toBe(true);
    }
    expect(ring.reduce((sum, q) => sum + q[3], 0)).toBeCloseTo(0);
  });

  it('keeps the middle of the plate inside it, where the rim closes over the cut', () => {
    for (const [y, z, outY, outZ] of ring) {
      const far = Math.hypot(outY - y, outZ - z);
      expect(far).toBeGreaterThan(1);
      expect(far).toBeLessThan(6);
    }
  });
});
