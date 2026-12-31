import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { soft, turned } from './claw-shell';
import { KIND } from './look';
import { Skin } from './shell';

const FORM = [
  { z: -5, w: 3, t: 3, b: 3 },
  { z: 0, w: 4, t: 5, b: 3 },
  { z: 5, w: 3, t: 4, b: 3 },
];
/** How many of the triangles face the way their corners say, and how many of the corners look out of the body. */
function sides(g: ReturnType<typeof soft>) {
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

describe('smooth bodies of the new look', () => {
  it('look out on every side, also when seen in a mirror', () => {
    const g = soft(FORM, KIND.ceramic, 0.5);
    for (const body of [g, turned(g.clone().scale(1, 1, -1))]) {
      expect(sides(body).same).toBeGreaterThan(0.98);
      expect(sides(body).out).toBeGreaterThan(0.95);
    }
  });
  it('say for each corner what they are made of', () => {
    const s = soft(FORM, KIND.titanium, 0.25).getAttribute('aPlate');
    for (let i = 0; i < s.count; i++) {
      expect(s.getZ(i)).toBe(0.25);
      expect(s.getW(i)).toBe(KIND.titanium);
      expect(Number.isFinite(s.getX(i) + s.getY(i))).toBe(true);
    }
  });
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
