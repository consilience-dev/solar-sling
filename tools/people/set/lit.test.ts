import { describe, expect, it } from 'vitest';
import { CHANCE, chance, lit } from './lit.js';

const dark = { r: 0, g: 0, b: 0 };
const NIGHT = {
  ...{ strip: dark, lamp: dark, beacon: dark, open: dark, glass: dark, sign: dark },
  ...{ exit: dark, burst: dark, burstAt: { x: 0, y: -9999, z: 0 } },
  ...{ exitAt: -1e6, dead: 0, calm: 0 },
};
const white = { r: 1, g: 1, b: 1 };

describe('the light on him', () => {
  it('gives nothing but the faint light of the walls when nothing burns', () => {
    const { white: a, red, around } = lit([0, 0, -500], NIGHT);
    expect([...a.colour, ...red.colour]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(Math.max(...around)).toBeLessThan(0.3);
  });

  it('comes from the door while that is open, and more so close to it', () => {
    const near = lit([0, 0, -150], { ...NIGHT, open: white }).white;
    const far = lit([0, 0, -1500], { ...NIGHT, open: white }).white;
    expect(near.way[2]).toBeGreaterThan(0.9);
    expect(near.colour[0]).toBeGreaterThan(5 * (far.colour[0] ?? 0));
  });

  it('comes from above between two lamps, and is as red as the tubes', () => {
    const { white: a } = lit([0, 0, -73], { ...NIGHT, lamp: white });
    expect(a.way[1]).toBeGreaterThan(0.7);
    const { red } = lit([0, 0, -500], { ...NIGHT, strip: { r: 1, g: 0.1, b: 0 } });
    expect(red.colour[1]).toBeCloseTo((red.colour[0] ?? 0) * 0.1, 6);
    expect(red.colour[2]).toBe(0);
  });

  it('does not jump while he runs under the lamps', () => {
    const u = { ...NIGHT, lamp: white, strip: { r: 1, g: 0.1, b: 0 }, dead: 0.5 };
    for (let z = -3000; z < -100; z += 5) {
      const [a, b] = [lit([0, 0, z], u), lit([0, 0, z + 5], u)];
      for (const k of ['white', 'red'] as const) {
        const [p, q] = [a[k].colour[0] ?? 0, b[k].colour[0] ?? 0];
        expect(Math.abs(p - q)).toBeLessThan(0.12);
      }
    }
  });

  it('knows which lamps are out by a number that a graphics chip gets the same', () => {
    for (let k = -60; k <= 0; k++)
      for (const list of Object.values(CHANCE) as [number, number, number][]) {
        const short = Math.fround(Math.fround(k * k) * Math.fround(list[0]));
        const x = Math.fround(short - Math.fround(k * Math.fround(list[1])) + list[2]);
        const off = Math.abs(chance(k, list) - (x - Math.floor(x)));
        expect(Math.min(off, 1 - off)).toBeLessThan(1e-3);
      }
  });
});
