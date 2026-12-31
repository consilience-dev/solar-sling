import { type BufferGeometry, InstancedMesh, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { RING, ring } from './ring';

const parts = ring().children.filter(
  (o): o is Mesh<BufferGeometry> => o instanceof Mesh && !(o instanceof InstancedMesh),
);

/** The largest smooth body: the armour of both arms, the long body, the stem and the mount. */
const armour = parts
  .filter((m) => m.geometry.getAttribute('aPlate'))
  .reduce((a, b) =>
    b.geometry.getAttribute('position').count > a.geometry.getAttribute('position').count ? b : a,
  ).geometry;

describe('the new ring', () => {
  it('shows the outside of both arms, not the inside', () => {
    const p = armour.getAttribute('position');
    const at = (i: number) => new Vector3().fromBufferAttribute(p, i);
    const seen = { left: [0, 0], right: [0, 0] };
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
      const mid = a.clone().add(b).add(c).divideScalar(3);
      // The lower half of the arms, where nothing else is.
      if (mid.y > -20 || Math.hypot(mid.x, mid.y) < 150) continue;
      const heart = new Vector3(mid.x, mid.y, 0).setLength(RING.r);
      const face = b.sub(a).cross(c.sub(a));
      if (face.length() < 1e-3) continue;
      const side = seen[mid.x < 0 ? 'left' : 'right'];
      side[0]!++;
      if (face.dot(mid.sub(heart)) > 0) side[1]!++;
    }
    for (const [all, out] of Object.values(seen)) {
      expect(all).toBeGreaterThan(500);
      expect(out! / all!).toBeGreaterThan(0.9);
    }
  });
  it('is open below, and leaves its middle to the ball', () => {
    for (const { geometry } of parts) {
      const p = geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        expect(Number.isFinite(x + y + z)).toBe(true);
        if (Math.hypot(x, y, z) < RING.ball - 0.5)
          throw new Error(`something is in the ball: ${[x, y, z]}`);
        if (y < -RING.r && Math.abs(x) < 60) throw new Error('something closes the ring');
      }
    }
  });
  it('has its lamps along the inner edge and nowhere else', () => {
    const lamps = parts.filter((m) => m.material instanceof MeshBasicMaterial);
    expect(lamps.length).toBeGreaterThan(100);
    for (const { geometry } of lamps) {
      geometry.computeBoundingSphere();
      const { x, y, z } = geometry.boundingSphere!.center;
      expect(Math.hypot(x, y)).toBeLessThan(RING.r);
      expect(Math.abs(z)).toBeLessThan(1);
    }
  });
});
