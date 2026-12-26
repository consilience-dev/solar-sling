import { describe, expect, it } from 'vitest';
import { around } from './lids.js';
import { share, TUNING } from './neck.js';
import { sides } from './teeth.js';

describe('the inside of her mouth', () => {
  it('knows the lower lip from the upper one by its place on the rim, not by height', () => {
    const side = sides(40, 19);
    expect(side).toHaveLength(40);
    expect([...side.slice(1, 19)].every((s) => s < 0)).toBe(true);
    expect([...side.slice(20)].every((s) => s > 0)).toBe(true);
  });

  it('closes in both corners, so that the lining does not fold over there', () => {
    const side = sides(40, 19);
    expect(side[0]).toBeCloseTo(0);
    expect(side[19]).toBeCloseTo(0);
    expect(Math.abs(side[1] ?? 1)).toBeLessThan(0.2);
    expect(side[9]).toBeCloseTo(-1);
  });
});

describe('the bend of her neck', () => {
  it('leaves her chin, her cheeks and the edge of her jaw alone', () => {
    for (const [z, y] of TUNING.jaw as [number, number][]) {
      expect(share(y, z)).toBe(0);
      expect(share(y + 3, z)).toBe(0);
    }
  });

  it('still corrects her neck, and comes in without a step', () => {
    expect(share(147, 9)).toBe(1);
    expect(share(150, -3)).toBe(1);
    let last = 0;
    for (let y = 152; y > 148; y -= 0.05) {
      const s = share(y, 9.1);
      expect(s - last).toBeGreaterThanOrEqual(0);
      expect(s - last).toBeLessThan(0.04);
      last = s;
    }
    expect(last).toBe(1);
  });
});

describe('the inside of her lids', () => {
  it('goes round the eye in order, whatever order the points come in', () => {
    const at = (i: number) => [Math.cos(i), 0.4 * Math.sin(i)];
    const loop: number[] = around([5, 1, 3, 0, 4, 2, 6], at);
    const start = loop.indexOf(0);
    expect(loop.map((_, i) => loop[(start + i) % 7])).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});
