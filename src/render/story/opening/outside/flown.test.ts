import { type Matrix4, Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MOUTH } from '../../attack/field';
import { ALONG, OUT, TOUCH } from './flown';
import type { Heavy } from './heavy';
import { lost, wreckage } from './shots';

/** Half of a ship: across, up and along. */
const HALF = {
  ...{ his: new Vector3(0.64, 0.15, 0.62), one: new Vector3(0.46, 0.16, 0.74) },
  two: new Vector3(0.46, 0.16, 0.74),
};
const posed = (q: Heavy) => {
  const o = new Object3D();
  o.position.copy(q.at);
  o.lookAt(q.at.clone().multiplyScalar(2).sub(q.ahead));
  o.rotateZ(q.lean);
  o.updateMatrixWorld();
  return o.matrixWorld;
};
/** Whether a side of one of the two boxes parts them. */
function isApart(a: Matrix4, ha: Vector3, b: Matrix4, hb: Vector3): boolean {
  const axes = (m: Matrix4) => {
    const all = [new Vector3(), new Vector3(), new Vector3()] as const;
    m.extractBasis(...all);
    return all;
  };
  const [u, w] = [axes(a), axes(b)];
  const far = new Vector3().setFromMatrixPosition(b).sub(new Vector3().setFromMatrixPosition(a));
  const reach = (all: readonly Vector3[], h: Vector3, n: Vector3) =>
    all.reduce((sum, x, i) => sum + Math.abs(x.dot(n)) * h.getComponent(i), 0);
  return [...u, ...w].some((n) => Math.abs(far.dot(n)) > reach(u, ha, n) + reach(w, hb, n));
}

describe('the ways of the three small ships', () => {
  it('never lead one into another', () => {
    for (let s = 0.5; s < 15; s += 0.1)
      for (const [a, b] of [
        ['one', 'two'],
        ['one', 'his'],
        ['two', 'his'],
      ] as const)
        expect(
          isApart(posed(OUT[a](s)!), HALF[a], posed(OUT[b](s)!), HALF[b]),
          `${a} and ${b} at ${s.toFixed(1)}`,
        ).toBe(true);
  });

  it('are slow: 7 metres a second in the mouth, and no main engine before the ship is clear', () => {
    for (const id of ['one', 'two', 'his'] as const) {
      const way = OUT[id];
      // The nose touches the field at the told second.
      const half = id === 'his' ? HALF.his.z : HALF.one.z;
      expect(way(TOUCH[id])!.at.x - half).toBeCloseTo(MOUTH.at[0]);
      expect(way(TOUCH[id] + 2)!.go.length() * 10).toBeCloseTo(7, 1);
      for (let s = TOUCH[id]; way(s)!.at.x > -8; s += 0.1) expect(way(s)!.drive).toBeLessThan(0.1);
    }
    for (let s = 0; s < 8; s += 0.5) expect(ALONG(s)!.go.length() * 10).toBeLessThan(13.5);
  });

  it('lead him past the people and the wreckage, never into them', () => {
    const near = new Vector3();
    for (let s = 0; s <= 6; s += 0.1) {
      const back = posed(ALONG(s)!).clone().invert();
      const all = [
        ...lost(s).map(({ at }) => ({ at, wide: 0.08 })),
        ...wreckage(s).map(({ at, size }) => ({ at, wide: size })),
      ];
      for (const [i, { at, wide }] of all.entries()) {
        near.copy(at).applyMatrix4(back);
        const [x, y, z] = [near.x, near.y, near.z].map(Math.abs) as [number, number, number];
        const { his } = HALF;
        const isIn = x < his.x + wide && y < his.y + wide && z < his.z + wide;
        expect(isIn, `${i} at ${s.toFixed(1)}`).toBe(false);
      }
    }
  });
});
