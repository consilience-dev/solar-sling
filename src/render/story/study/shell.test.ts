import { type BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Skin } from './shell';

/** How many of the triangles face the way their corners say, and how many of the corners look out of the body. */
function sides(g: BufferGeometry) {
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  const at = (i: number) => new Vector3().fromBufferAttribute(p, i);
  let [same, out, all] = [0, 0, 0];
  for (let i = 0; i < p.count; i += 3) {
    const face = at(i + 1)
      .sub(at(i))
      .cross(at(i + 2).sub(at(i)));
    if (face.length() < 1e-6) continue;
    const normal = new Vector3().fromBufferAttribute(n, i);
    all++;
    if (face.dot(normal) > 0) same++;
    if (normal.dot(at(i)) > 0) out++;
  }
  return { same: same / all, out: out / all };
}

describe('turned bodies of the new look', () => {
  it('a turned chamber looks inward, and a drum outward', () => {
    for (const inside of [false, true]) {
      const skin = new Skin();
      const line = [
        [0, 1],
        [1, 1],
        [2, 1],
      ] as const;
      const look = { lot: 0, kind: 0, tone: 1 };
      skin.turned(line, new Vector3(), new Vector3(0, 0, 1), look, { inside });
      const g = skin.done();
      const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
      expect(p.getX(0) * n.getX(0) + p.getY(0) * n.getY(0) > 0).toBe(!inside);
      expect(sides(g).same).toBeGreaterThan(0.98);
    }
  });
});
