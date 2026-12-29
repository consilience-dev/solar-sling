import type { Material, Mesh } from 'three';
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

  it('draws the depth of each part before its paint, so that no hidden metal is painted', () => {
    for (const part of wreck().group.children as Mesh[]) {
      const first = part.children[0] as Mesh;
      expect(first.geometry).toBe(part.geometry);
      expect(first.renderOrder).toBeLessThan(part.renderOrder);
      expect((first.material as Material).colorWrite).toBe(false);
      expect((first.material as Material).side).toBe((part.material as Material).side);
      expect(first.castShadow).toBe(false);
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

  it('has a fin whose skin is burnt darkest where it broke off, with bare beams reaching out of it', () => {
    const fin = (wreck().group.children as Mesh[])[3]!.geometry;
    const [at, skin, soot] = ['position', 'aSkin', 'aSoot'].map((k) => fin.getAttribute(k)!);
    let [plates, beams, tip] = [Infinity, Infinity, -Infinity];
    for (let i = 0; i < at!.count; i++) {
      const x = at!.getX(i);
      if (skin!.getX(i) === 0) beams = Math.min(beams, x);
      else {
        plates = Math.min(plates, x);
        if (x > tip) tip = x;
      }
    }
    expect(beams).toBeLessThan(plates);
    for (let i = 0; i < at!.count; i++) {
      if (skin!.getX(i) === 0) continue;
      if (at!.getX(i) > tip - 0.01) expect(soot!.getX(i)).toBeLessThan(0.2);
      if (at!.getX(i) < plates + 0.01) expect(soot!.getX(i)).toBeGreaterThan(0.8);
    }
  });
});
