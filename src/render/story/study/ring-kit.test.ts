import { type BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { KIND } from './look';
import { box, gun, type Place, slab } from './ring-kit';
import { Skin } from './shell';

const look = { lot: 0, kind: KIND.ceramic, tone: 1 };
const faces = (g: BufferGeometry) => {
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  return Array.from({ length: p.count / 3 }, (_, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, t * 3 + k));
    return {
      mid: a!.clone().add(b!).add(c!).divideScalar(3),
      turn: b!.clone().sub(a!).cross(c!.clone().sub(a!)).normalize(),
      normal: new Vector3().fromBufferAttribute(n, t * 3),
    };
  });
};

describe('parts of the ring', () => {
  it('look out of their surface, also of a mirrored one, and their light agrees', () => {
    for (const side of [-1, 1]) {
      const wall: Place = (u, v, h) => new Vector3(side * u, v, h);
      const to = new Skin();
      slab(to, wall, {
        rows: [
          [0, 1, 3],
          [2, 0, 4],
          [10, 0, 4],
        ],
        // Without a groove under its edge: all of it looks up or aside.
        ...{ folds: [2], lift: [0.6, 0.4], deep: 0.2, bevel: 0.1, look },
      });
      box(to, wall, [20, 24], [0, 3], [0, 2], look);
      const all = faces(to.done());
      expect(all.length).toBeGreaterThan(30);
      for (const { turn, normal } of all) {
        expect(turn.z).toBeGreaterThan(-1e-6);
        expect(turn.dot(normal)).toBeGreaterThan(0.9);
      }
    }
  });
  it('have a groove under the edge of a thick plate, and still enclose it from outside', () => {
    const wall: Place = (u, v, h) => new Vector3(u, v, h);
    const to = new Skin();
    slab(to, wall, {
      rows: [
        [0, 0, 6],
        [9, 0, 6],
      ],
      ...{ lift: [3, 3], deep: 0, bevel: 0.1, look },
    });
    const all = faces(to.done());
    expect(all.some((f) => f.turn.z < -0.9)).toBe(true);
    // What it encloses over the ground is a little less than a plain block: only faces that look outward add up to that.
    let holds = 0;
    const g = to.done().getAttribute('position');
    for (let i = 0; i < g.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(g, i + k));
      holds += a!.dot(b!.cross(c!)) / 6;
    }
    expect(holds).toBeGreaterThan(9 * 6 * 3 * 0.7);
    expect(holds).toBeLessThan(9 * 6 * 3);
  });
  it('make a weapon that is small, and rests on its table', () => {
    const g = gun();
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    expect(max.y).toBeLessThan(1.8);
    expect(Math.max(max.x - min.x, max.z - min.z)).toBeLessThan(4);
    expect(g.getAttribute('position').count / 3).toBeLessThan(4000);
  });
});
