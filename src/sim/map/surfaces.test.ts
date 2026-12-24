import { describe, expect, it } from 'vitest';
import { isNear, spotOn } from './surfaces';
import type { Opening, Surface } from './types';

/** The ground, at y = 0. */
const ground = (openings: Opening[]): Surface => ({
  ...{ x: 0, y: 0, z: 0, normal: [0, 1, 0], along: [0, 0, 1] },
  ...{ length: 1000, width: 1000, openings },
});
const isOver = (surface: Surface, x: number, z: number): boolean =>
  spotOn(surface, { x, y: 5, z }).isOver;

describe('openings in a flat surface', () => {
  it('are strips where the surface is not there', () => {
    const cut = ground([{ x: 100, y: 0, z: 0, way: [0, 0, 1], length: 200, width: 40 }]);
    expect(isOver(cut, 100, 0)).toBe(false);
    expect(isOver(cut, 119, 99)).toBe(false);
    expect(isOver(cut, 121, 0)).toBe(true);
    expect(isOver(cut, 100, 101)).toBe(true);
    expect(isOver(cut, -100, 0)).toBe(true);
    expect(spotOn(cut, { x: 100, y: 5, z: 0 }).height).toBe(5);
  });

  it('may bend round a middle', () => {
    const quarter = (Math.PI / 2) * 200;
    const cut = ground([
      { x: 0, y: 0, z: 0, way: [0, 0, 1], length: quarter, width: 40, bend: 200 },
    ]);
    expect(isOver(cut, 0, 200)).toBe(false);
    expect(isOver(cut, 141, 141)).toBe(false);
    expect(isOver(cut, 200, 0)).toBe(true);
    expect(isOver(cut, 0, 170)).toBe(true);
    expect(isOver(cut, 0, -200)).toBe(true);
  });

  it('do not reach past the edges of the surface', () => {
    const cut = ground([{ x: 500, y: 0, z: 0, way: [0, 0, 1], length: 200, width: 40 }]);
    expect(isOver(cut, 510, 0)).toBe(false);
    expect(isOver(cut, 530, 0)).toBe(false);
    expect(isOver(cut, 470, 0)).toBe(true);
  });
});

describe('the quick look', () => {
  it('never passes over a surface within reach, flat or bent', () => {
    const REACH = 30;
    for (const bend of [undefined, -300, 400, 90]) {
      const sheet: Surface = {
        ...{ x: 20, y: -30, z: 50, normal: [0, 0.6, -0.8], along: [0, 0.8, 0.6] },
        ...{ length: 500, width: 200, bend },
      };
      let near = 0;
      for (let x = -400; x <= 400; x += 25)
        for (let y = -500; y <= 500; y += 25)
          for (let z = -500; z <= 500; z += 25) {
            const { isOver, height } = spotOn(sheet, { x, y, z });
            if (!isOver || Math.abs(height) >= REACH) continue;
            near += 1;
            expect(isNear(sheet, { x, y, z }, REACH)).toBe(true);
          }
      expect(near).toBeGreaterThan(50);
      expect(isNear(sheet, { x: 0, y: 0, z: 900 }, REACH)).toBe(false);
    }
  });
});
