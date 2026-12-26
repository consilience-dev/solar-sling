import { describe, expect, it } from 'vitest';
import { ball, both, join, skin } from './flesh';

describe('flesh', () => {
  it('draws a closed skin that faces outward, on the shape itself', () => {
    const g = skin(ball([0, 0, 0], 1), [-1.3, -1.3, -1.3], [1.3, 1.3, 1.3], 0.08);
    const at = g.getAttribute('position');
    const index = g.getIndex()!;
    for (let i = 0; i < at.count; i++)
      expect(Math.hypot(at.getX(i), at.getY(i), at.getZ(i))).toBeCloseTo(1, 1);
    // The volume that the faces enclose is that of the ball only if all of them look out and none is missing.
    let volume = 0;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const q = index.getX(i + k);
        return [at.getX(q), at.getY(q), at.getZ(q)] as const;
      }) as [
        readonly [number, number, number],
        readonly [number, number, number],
        readonly [number, number, number],
      ];
      volume +=
        (a[0] * (b[1] * c[2] - b[2] * c[1]) +
          a[1] * (b[2] * c[0] - b[0] * c[2]) +
          a[2] * (b[0] * c[1] - b[1] * c[0])) /
        6;
    }
    expect(volume).toBeGreaterThan(4.1);
    expect(volume).toBeLessThan(4.25);
  });
  it('is the same on both sides, and joins softly', () => {
    const f = both(ball([1, 0, 0], 0.5));
    expect(f(0.7, 0.2, 0)).toBe(f(-0.7, 0.2, 0));
    expect(join(1, 1, 0.4)).toBeCloseTo(0.9);
    expect(join(0, 5, 0.4)).toBe(0);
  });
});
