import { describe, expect, it } from 'vitest';
import { around } from './lids.js';
import { share, TUNING } from './neck.js';
import { TUNING as PAINT, through } from './paint.js';
import { forward, sides, squared } from './teeth.js';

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

describe('her teeth', () => {
  /** Human Lab's layout: 7 teeth a side, 15 rows of 19 points, and a cutting edge that is narrow and at its own height. */
  const row = () => {
    const at: number[][] = [];
    for (let k = 0; k < 14; k++)
      for (let j = 0; j < 15; j++)
        for (let i = 0; i < 19; i++) {
          const wide = 0.4 * Math.min(1, 0.4 + j * 0.15);
          const x = k + wide * Math.cos((i / 18) * 2 * Math.PI);
          at.push([x, 155.4 + 0.05 * (k % 7) + 0.08 * j]);
        }
    const point = (i: number) => at[i] as [number, number];
    return {
      count: at.length,
      getX: (i: number) => point(i)[0],
      getY: (i: number) => point(i)[1],
      setX: (i: number, v: number) => {
        point(i)[0] = v;
      },
      setY: (i: number, v: number) => {
        point(i)[1] = v;
      },
    };
  };

  it('end at one height in front, and are nearly as wide at the edge as above it', () => {
    const teeth = row();
    squared(teeth);
    const [round, tooth] = [19, 19 * 15];
    for (const k of [0, 1, 2, 7, 8, 9]) expect(teeth.getY(k * tooth)).toBeCloseTo(155.4);
    expect(teeth.getY(4 * tooth)).toBeCloseTo(155.6);
    const width = (j: number) => teeth.getX(j * round) - teeth.getX(j * round + 9);
    expect(width(0) / width(4)).toBeGreaterThan(0.9);
    expect(width(1) / width(4)).toBeGreaterThan(0.9);
  });

  it('lie flatter in front, and the back ones stay where they were', () => {
    expect(forward(0, 0.26)).toBe(0);
    expect(forward(1.5, 0.26)).toBeGreaterThan(0.5);
    expect(forward(-1.5, 0.26)).toBe(forward(1.5, 0.26));
    expect(forward(3, 0.26)).toBe(0);
    for (let x = 0; x < 3; x += 0.05)
      expect(Math.abs(forward(x + 0.05, 0.26) - forward(x, 0.26))).toBeLessThan(0.06);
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

describe('the light through her ears', () => {
  /** A number that can do what the shader's numbers do. */
  const number = (v: number) => ({
    v,
    mul: (k: number) => number(v * k),
    min: (k: number) => number(Math.min(v, k)),
  });

  it('is never brighter than thin skin can be, however thin the card takes the edge to be', () => {
    const [red] = PAINT.most as [number, number, number];
    const seen = (thick: number) => through(number(Math.exp(-1.5 * thick)), red).v;
    expect(seen(-20)).toBe(red);
    expect(seen(1)).toBeCloseTo(PAINT.glow * Math.exp(-1.5));
    expect(red).toBeGreaterThan(PAINT.glow);
  });
});
