import { describe, expect, it } from 'vitest';
import { inside } from './signs';

describe('a sign for something out of the picture', () => {
  it('leaves what is in the picture where it is', () => {
    expect(inside({ x: 0.3, y: 0.6, isAhead: true })).toEqual({ x: 0.3, y: 0.6, isOut: false });
  });

  it('stands at the edge, on the way to it', () => {
    const at = inside({ x: 4.5, y: 1.5, isAhead: true });
    expect(at.isOut).toBe(true);
    expect(at.x).toBeCloseTo(0.94, 6);
    expect((at.y - 0.5) / (at.x - 0.5)).toBeCloseTo(1 / 4, 6);
  });

  it('stands at the edge for a thing behind, dead behind too', () => {
    expect(inside({ x: 0.6, y: 0.5, isAhead: false })).toMatchObject({ x: 0.94, isOut: true });
    expect(inside({ x: 0.5, y: 0.5, isAhead: false })).toMatchObject({
      x: 0.5,
      y: 0.94,
      isOut: true,
    });
  });
});
