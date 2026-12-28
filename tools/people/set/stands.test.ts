import { describe, expect, it } from 'vitest';
import { secondIn, standing } from './stands.js';

const cast = {
  ...{ name: 'thrown', x: 5, z: -1040 },
  ...{ slips: { at: 0.14, takes: 0.36, far: -62 }, slows: { at: 0.52, to: 0.3 } },
};

describe('where he stands', () => {
  it('has a place also when he is not in the cast of the picture before', () => {
    expect(standing(undefined, 12, cast)).toEqual([5, 0, -1040, 0]);
    expect(standing(undefined, 12, null)).toEqual([0, 0, 0, 0]);
  });

  it('slides him to the side while the ship jumps, and no further', () => {
    const o = { x: 1, y: 2, z: 3, yaw: 4 };
    expect(standing(o, 0, cast)).toEqual([6, 2, -1037, 4]);
    expect(standing(o, 9, cast)[0]).toBeCloseTo(6 - 62);
  });

  it('lets him go on more slowly without a jump', () => {
    expect(secondIn(0.52, cast)).toBeCloseTo(0.52);
    expect(secondIn(1.52, cast)).toBeCloseTo(0.82);
    expect(secondIn(2, { name: 'evening', from: 0.5 })).toBe(1.5);
  });
});
