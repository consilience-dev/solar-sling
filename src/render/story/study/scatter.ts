import {
  BoxGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { Rng } from '@/contracts/core-api';
import { block } from './hull';

/** Torn pieces of hull that fly out from a place: `far` how far the most distant are, `way` where most of them go. */
export function wreckage(
  m: MeshStandardMaterial,
  rng: Rng,
  many: number,
  from: Vector3,
  far: number,
  size: number,
  way = new Vector3(),
): InstancedMesh {
  const mesh = new InstancedMesh(block(), m, many);
  const q = new Quaternion();
  const p = new Vector3();
  for (let i = 0; i < many; i++) {
    const d = far * rng.float() ** 1.6;
    p.set(rng.normal(), rng.normal(), rng.normal())
      .normalize()
      .add(way)
      .multiplyScalar(d)
      .add(from);
    q.set(rng.normal(), rng.normal(), rng.normal(), rng.normal()).normalize();
    const k = size * (0.1 + 1.2 * rng.float() ** 9);
    mesh.setMatrixAt(
      i,
      new Matrix4().compose(
        p,
        q,
        new Vector3(k * rng.range(0.6, 1.6), k * rng.range(0.04, 0.2), k * rng.range(0.5, 3.4)),
      ),
    );
    mesh.setColorAt(i, new Color().setScalar(rng.range(0.4, 1)));
  }
  return mesh;
}

/** Hot scraps that fly straight out of a fire, drawn as long as they move while the picture is taken. */
export function sparks(
  rng: Rng,
  many: number,
  from: Vector3,
  far: number,
  thick: number,
  way = new Vector3(),
  color = new Color(9, 3.2, 0.8),
): InstancedMesh {
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), many);
  mesh.userData.isLight = true;
  const [q, p, ahead] = [new Quaternion(), new Vector3(), new Vector3(0, 0, 1)];
  for (let i = 0; i < many; i++) {
    p.set(rng.normal(), rng.normal(), rng.normal())
      .normalize()
      .addScaledVector(way, 1.1)
      .multiplyScalar(0.25 + 0.75 * rng.float());
    const d = far * rng.range(0.25, 1) ** 1.3;
    const long = far * 0.09 * p.length() * rng.range(0.3, 1.2);
    p.normalize();
    q.setFromUnitVectors(ahead, p);
    const k = thick * rng.range(0.4, 1.3);
    mesh.setMatrixAt(
      i,
      new Matrix4().compose(p.multiplyScalar(d).add(from), q, new Vector3(k, k, long)),
    );
    mesh.setColorAt(i, color.clone().multiplyScalar(rng.range(0.15, 1.2) * (1.15 - d / far)));
  }
  return mesh;
}
