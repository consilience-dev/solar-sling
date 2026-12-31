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
        ...{ folds: [2], lift: [2, 1], deep: 1, bevel: 0.2, look },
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
  it('make a weapon whose shell looks outward', () => {
    const shell = faces(gun()).slice(0, 40);
    const mid = new Vector3(0, 0.4, 0);
    for (const f of shell) expect(f.turn.dot(f.mid.clone().sub(mid))).toBeGreaterThan(0);
  });
});
