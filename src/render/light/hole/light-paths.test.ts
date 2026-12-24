import { describe, expect, it } from 'vitest';
import relativity from '../../shaders/relativity.glsl?raw';
import { bentSource } from './lens';
import { COLUMNS, darkAngle, fillTable, sourceAngle, TABLE_SIZE } from './light-paths';

describe('light round a black hole', () => {
  it('has a dark disc of half the sky at one and a half radii, and of 2.6 radii from far away', () => {
    expect(darkAngle(1.5)).toBeCloseTo(Math.PI / 2, 3);
    expect(darkAngle(1000) * 1000).toBeCloseTo(2.598, 2);
    expect(darkAngle(1.1)).toBeGreaterThan(Math.PI / 2);
  });

  it('is bent by two radii over the distance at which it passes, far out', () => {
    const [r, by] = [1e5, 200];
    // Half a ray's bend is on the way in and half on the way out, and nearly all of it is near the hole.
    expect((by / r - sourceAngle(by / r, r)) * by).toBeCloseTo(2 + (15 * Math.PI) / 16 / by, 1);
  });

  it('comes from ever farther round as the edge of the disc is reached', () => {
    const [r, dark] = [5, darkAngle(5)];
    let last = Math.PI;
    for (const off of [1, 0.3, 0.1, 0.03, 0.01, 0.001, 0.0001]) {
      const source = sourceAngle(dark + off, r);
      expect(source).toBeLessThan(last);
      last = source;
    }
    expect(last).toBeLessThan(-Math.PI);
  });

  it('finds a star again where the table says that it is seen, and again on the other side', () => {
    for (const r of [1.2, 3, 12]) {
      const table = new Float32Array(TABLE_SIZE);
      fillTable(r, table);
      for (const i of [20, 100, 200, 250]) {
        const star = (Math.PI * i) / (COLUMNS - 1);
        const at = (COLUMNS + i) * 4;
        expect(Math.abs(sourceAngle(table[at]!, r) - star)).toBeLessThan(0.01);
        expect(Math.abs(sourceAngle(table[at + 2]!, r) + star)).toBeLessThan(0.06);
        // The second picture is always the fainter one.
        expect(table[at + 3]!).toBeLessThan(table[at + 1]!);
      }
    }
  });

  it('finds every seam in the relativity chunk', () => {
    const bent = bentSource(relativity);
    expect(bent).toContain('lensSource(relBoostDir(');
    expect(bentSource('void main() {}')).toBe('void main() {}');
  });
});
