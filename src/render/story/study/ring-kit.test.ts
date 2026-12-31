import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { KIND } from './look';
import { type Place, tile } from './ring-kit';
import { Skin } from './shell';

const look = { lot: 0, kind: KIND.ceramic, tone: 1 };
describe('plates of the ring', () => {
  it('look away from the surface they lie on, also on a mirrored one', () => {
    for (const side of [-1, 1]) {
      const wall: Place = (u, v, h) => new Vector3(side * u, v, h);
      const to = new Skin();
      tile(to, wall, [0, 10], [0, 4], { lift: [1, 1], deep: 1, bevel: 0.4, look });
      const p = to.done().getAttribute('position');
      const at = (i: number) => new Vector3().fromBufferAttribute(p, i);
      for (let i = 0; i < p.count; i += 3) {
        const face = at(i + 1)
          .sub(at(i))
          .cross(at(i + 2).sub(at(i)));
        expect(face.z).toBeGreaterThan(-1e-6);
      }
    }
  });
  it('are darker at their foot, where little light comes', () => {
    const to = new Skin();
    tile(to, (u, v, h) => new Vector3(u, v, h), [0, 10], [0, 4], {
      lift: [1, 1],
      deep: 1,
      bevel: 0.4,
      look,
    });
    const g = to.done();
    const [p, c] = [g.getAttribute('position'), g.getAttribute('color')];
    for (let i = 0; i < p.count; i++) if (p.getZ(i) < -0.9) expect(c.getX(i)).toBeLessThan(0.3);
  });
});
