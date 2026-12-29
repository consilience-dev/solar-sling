import { describe, expect, it } from 'vitest';
import { makeRng } from '@/core/prng';
import { inWindow62, WINDOW_62 } from './script';
import { chunk, wreck } from './wreck';

describe('the mix of wreckage in his window', () => {
  it('is made of solid pieces whose every corner has a place', () => {
    const g = chunk(makeRng(3), 4);
    expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    g.computeBoundingSphere();
    expect(g.boundingSphere!.radius).toBeGreaterThan(0.8);
    expect(g.boundingSphere!.radius).toBeLessThan(2.5);
  });

  it('places a piece as far from his eyes as asked', () => {
    const [s] = WINDOW_62;
    const [a, b] = [inWindow62(s, [0, 0, 10]), inWindow62(s, [0, 0, 40])];
    expect(a.distanceTo(b)).toBeCloseTo(30, 5);
  });

  it('is the same every time', () => {
    const places = () => wreck().group.children.map((c) => c.position.toArray());
    expect(places()).toEqual(places());
  });
});
