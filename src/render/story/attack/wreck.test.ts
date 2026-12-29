import type { Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { inWindow62, WINDOW_62 } from './script';
import { wreck } from './wreck';

describe('the mix of wreckage in his window', () => {
  it('is cut out of the ship: each part lies round its own middle, and every corner has a place', () => {
    const { group } = wreck();
    expect(group.children.length).toBeGreaterThan(4);
    for (const { geometry: g } of group.children as Mesh[]) {
      const at = Array.from(g.getAttribute('position').array);
      expect(at.length).toBeGreaterThan(900);
      expect(at.every(Number.isFinite)).toBe(true);
      g.computeBoundingSphere();
      expect(g.boundingSphere!.center.length()).toBeLessThan(3);
      expect(g.boundingSphere!.radius).toBeLessThan(10);
    }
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
