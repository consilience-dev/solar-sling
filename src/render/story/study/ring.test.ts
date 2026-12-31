import {
  type BufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { guns, RING, ring } from './ring';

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
    // How much of their surface there is, and how much of it looks out.
    const seen = { left: [0, 0], right: [0, 0] };
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
      const mid = a.clone().add(b).add(c).divideScalar(3);
      // The lower half of the arms, where nothing else is, and not the channel along the inner edge, whose walls look at each other.
      if (mid.y > -20 || Math.hypot(mid.x, mid.y) < RING.r - 4) continue;
      const heart = new Vector3(mid.x, mid.y, 0).setLength(RING.r);
      const face = b.sub(a).cross(c.sub(a));
      if (face.length() < 1e-3) continue;
      // Only what lies flat on the arm: the sides of plates, tracks and fins look at each other, and that is right.
      const out = face.dot(mid.clone().sub(heart).normalize()) / face.length();
      if (Math.abs(out) < 0.7) continue;
      const side = seen[mid.x < 0 ? 'left' : 'right'];
      const area = face.length() / 2;
      side[0]! += area;
      if (out > 0) side[1]! += area;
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
  it('has its lamps on the arms, the stem, the front, the rear, and in the trenches of the body, and nowhere else', () => {
    const lights = parts.filter((m) => m.material instanceof MeshBasicMaterial);
    expect(lights.length).toBeGreaterThan(6);
    for (const { geometry } of lights) {
      const p = geometry.getAttribute('position');
      const at = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
      const isRear = at.every((v) => v.z < -300);
      const isStem = at.every((v) => Math.abs(v.x) < 30 && Math.abs(v.z) < 20 && v.y > RING.ball);
      const isArm = at.every((v) => Math.abs(Math.hypot(v.x, v.y) - RING.r) < 32);
      const isFront = at.every((v) => v.z > 40 && Math.abs(v.x) < 48);
      // In the trenches of the body, in its chasm, and under the steps of what commands it: never below its belly or over its top.
      const isTrench = at.every((v) => v.z < 66 && v.y > 215 && v.y < 302);
      expect(isRear || isStem || isArm || isFront || isTrench).toBe(true);
    }
  });
  it('turns each gun by itself, and the same way at the same time', () => {
    const { geometry, many, turn } = guns();
    const at = (t: number) => {
      const mesh = new InstancedMesh(geometry, new MeshBasicMaterial(), many);
      turn(mesh, t);
      return Array.from({ length: many }, (_, i) => {
        const m = new Matrix4();
        mesh.getMatrixAt(i, m);
        return m.elements.slice();
      });
    };
    const [a, b] = [at(3), at(9)];
    expect(at(3)).toEqual(a);
    a.forEach((m, i) => {
      expect(m.every(Number.isFinite)).toBe(true);
      // It stays where it stands and turns about its own axis.
      for (const k of [4, 5, 6, 12, 13, 14]) expect(b[i]![k]).toBeCloseTo(m[k]!, 4);
      expect(b[i]!.slice(0, 3)).not.toEqual(m.slice(0, 3));
    });
  });
});
