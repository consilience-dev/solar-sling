import { describe, expect, it } from 'vitest';
import { blackout, CHANCE, chance, lit } from './lit.js';

const dark = { r: 0, g: 0, b: 0 };
const NIGHT = {
  ...{ strip: dark, lamp: dark, beacon: dark, open: dark, glass: dark, sign: dark },
  ...{ exit: dark, burst: dark, burstAt: { x: 0, y: -9999, z: 0 } },
  ...{ exitAt: -1e6, dead: 0, calm: 0 },
};
const white = { r: 1, g: 1, b: 1 };
/** The camera, in front of him at `z`, on the side of the door or (-1) on the other. */
const eye = (z: number, side = 1) => ({ x: -60, y: 150, z: z + 220 * side });

describe('the light on him', () => {
  it('gives nothing but the faint light of the walls when nothing burns', () => {
    const { front: a, back: red, around } = lit([0, 0, -500], NIGHT, eye(-500));
    expect([...a.colour, ...red.colour]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(Math.max(...around)).toBeLessThan(0.3);
  });

  it('comes from the door while that is open, and more so close to it', () => {
    const near = lit([0, 0, -150], { ...NIGHT, open: white }, eye(-150)).front;
    const far = lit([0, 0, -1500], { ...NIGHT, open: white }, eye(-1500)).front;
    expect(near.way[2]).toBeGreaterThan(0.9);
    expect(near.colour[0]).toBeGreaterThan(5 * (far.colour[0] ?? 0));
  });

  it('comes from above between two lamps, and is as red as the tubes', () => {
    const { front: a } = lit([0, 0, -73], { ...NIGHT, lamp: white }, eye(-73));
    expect(a.way[1]).toBeGreaterThan(0.7);
    const night = { ...NIGHT, strip: { r: 1, g: 0.1, b: 0 } };
    const { back: red } = lit([0, 0, -500], night, eye(-500));
    expect(red.colour[1]).toBeCloseTo((red.colour[0] ?? 0) * 0.1, 6);
    expect(red.colour[2]).toBe(0);
  });

  it('puts a lamp on his face when it hangs on the side of the camera, and on his edges when it hangs behind him', () => {
    const u = { ...NIGHT, open: white };
    const [seen, behind] = [
      lit([0, 0, -1500], u, eye(-1500)),
      lit([0, 0, -1500], u, eye(-1500, -1)),
    ];
    expect(seen.front.colour[0]).toBeGreaterThan(0);
    expect(seen.back.colour[0]).toBe(0);
    expect(behind.front.colour[0]).toBe(0);
    expect(behind.back.colour[0]).toBeGreaterThan(0);
  });

  it('does not jump while he runs under the lamps', () => {
    const u = { ...NIGHT, lamp: white, strip: { r: 1, g: 0.1, b: 0 }, dead: 0.5 };
    // Each lamp slides over his face, so the light may change fast, but a jump stays as large in a step of half a centimetre.
    // The lamps far away come and go one bay after another: less than a hundredth of the brightest, nobody sees that.
    const step = 0.5;
    for (const k of ['front', 'back'] as const) {
      const run: number[] = [];
      for (let z = -3000; z < -100; z += step)
        run.push(lit([0, 0, z], u, eye(z))[k].colour[0] ?? 0);
      const jump = Math.max(...run.slice(1).map((v, i) => Math.abs(v - (run[i] ?? 0))));
      expect(jump).toBeLessThan(0.01 * Math.max(...run));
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

describe('the power failure behind him', () => {
  it('starts only when it is asked for, and reaches the door within a second', () => {
    expect(blackout(43, undefined)).toBeLessThan(-1e5);
    expect(blackout(43.4, 43.5)).toBeLessThan(-1e5);
    expect(blackout(43.6, 43.5)).toBeLessThan(blackout(43.8, 43.5));
    expect(blackout(44.3, 43.5)).toBeGreaterThan(47);
  });
});
