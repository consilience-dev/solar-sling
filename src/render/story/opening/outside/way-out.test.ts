import { Box3, InstancedMesh, Matrix4, Mesh, Object3D, Triangle, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/** Half of a small ship: across, up and along. His is the widest. */
const HALF = { his: [0.64, 0.15, 0.62], other: [0.46, 0.16, 0.74] } as const;
/** The plate that the mouth is cut out of. The paint leaves the hole open, so the plate itself is no wall there. */
const isCutPlate = (b: Box3) =>
  b.max.x < -6.35 && b.min.x > -6.5 && b.max.z - b.min.z > 5 && b.max.y - b.min.y > 1;

describe('the ways of the small ships', () => {
  let hull: Float32Array;
  let flown: typeof import('./shots').FLOWN;
  beforeAll(async () => {
    // The hull of this film.
    vi.stubEnv('VITE_PROPOSED', 'hulls,ships,space');
    vi.resetModules();
    const { warship } = await import('../../study/warship');
    flown = (await import('./shots')).FLOWN;
    const ship = warship('home', [], 1, true);
    ship.updateMatrixWorld(true);
    const all: number[] = [];
    const [v, place] = [new Vector3(), new Matrix4()];
    ship.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const at = o.geometry.getAttribute('position');
      const index = o.geometry.index;
      const many = o instanceof InstancedMesh ? o.count : 1;
      for (let k = 0; k < many; k++) {
        place.copy(o.matrixWorld);
        if (o instanceof InstancedMesh) {
          const one = new Matrix4();
          o.getMatrixAt(k, one);
          place.multiply(one);
        }
        for (let i = 0; i < (index ? index.count : at.count); i++)
          all.push(...v.fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(place));
      }
    });
    hull = new Float32Array(all);
  }, 60_000);
  afterAll(() => vi.unstubAllEnvs());

  it('lead through the open mouth, and never through the Titan', () => {
    const [ship, back, t, b] = [new Object3D(), new Matrix4(), new Triangle(), new Box3()];
    for (const [id, [way, from, to]] of Object.entries(flown)) {
      const half = new Vector3(...HALF[id === 'one' || id === 'two' ? 'other' : 'his']);
      const body = new Box3(half.clone().negate(), half);
      const far = half.length();
      for (let s = from; s < to; s += 1 / 24) {
        const q = way(s)!;
        ship.position.copy(q.at);
        ship.lookAt(q.at.clone().multiplyScalar(2).sub(q.ahead));
        ship.rotateZ(q.lean);
        ship.updateMatrixWorld();
        back.copy(ship.matrixWorld).invert();
        for (let k = 0; k < hull.length; k += 9) {
          // Most of the hull is far off. Ask only what lies in reach.
          if (Math.min(hull[k]!, hull[k + 3]!, hull[k + 6]!) > q.at.x + far) continue;
          if (Math.max(hull[k]!, hull[k + 3]!, hull[k + 6]!) < q.at.x - far) continue;
          if (Math.min(hull[k + 2]!, hull[k + 5]!, hull[k + 8]!) > q.at.z + far) continue;
          if (Math.max(hull[k + 2]!, hull[k + 5]!, hull[k + 8]!) < q.at.z - far) continue;
          t.a.fromArray(hull, k);
          t.b.fromArray(hull, k + 3);
          t.c.fromArray(hull, k + 6);
          if (isCutPlate(b.setFromPoints([t.a, t.b, t.c]))) continue;
          for (const p of [t.a, t.b, t.c]) p.applyMatrix4(back);
          expect(body.intersectsTriangle(t), `${id} at ${s.toFixed(2)}`).toBe(false);
        }
      }
    }
  }, 60_000);
});
