import { describe, expect, it } from 'vitest';
import { onFloor, remembered, secondIn, standing } from './stands.js';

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

  it('works out a moment once, and anew for another second or cast', () => {
    const asked: string[] = [];
    const pose = remembered((second: number, name: string) => asked.push(`${name} ${second}`));
    for (const second of [1, 1, 1, 2, 1]) pose(second, 'running');
    pose(1, 'thrown');
    expect(asked).toEqual(['running 1', 'running 2', 'running 1', 'thrown 1']);
  });

  it('sets a picture of a person on the floor, as tall as the person is', () => {
    const { high, middle } = onFloor(175, 0.062, 0.951);
    const y = (share: number) => middle + high * (0.5 - share);
    expect(y(0.951)).toBeCloseTo(0);
    expect(y(0.062)).toBeCloseTo(175);
  });
});
