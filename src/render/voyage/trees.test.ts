import {
  type InstancedBufferGeometry,
  type Material,
  type Mesh,
  PerspectiveCamera,
  Vector3,
  Vector4,
} from 'three';
import { describe, expect, it } from 'vitest';
import { ground, voyage } from '@/sim';
import type { RenderContext } from '../core/types';
import { airUniforms } from './air';
import { GROUND_LOOKS } from './looks';
import { METRES } from './scale';
import { TREES, Trees, treeShape } from './trees';

describe('the shapes of a tree', () => {
  const shapes = TREES.make.map((numbers) => treeShape(...numbers));

  it('are one high and stand on their foot, so that one can take over from the other', () => {
    for (const shape of shapes) {
      shape.computeBoundingBox();
      const { min, max } = shape.boundingBox!;
      expect(max.y).toBeGreaterThan(0.85);
      expect(max.y).toBeLessThan(1.2);
      expect(min.y).toBeGreaterThan(-0.01);
      expect(max.x - min.x).toBeGreaterThan(0.5);
      expect(max.x - min.x).toBeLessThan(1.1);
    }
  });

  it('get cheaper with distance, as there are more and more trees', () => {
    const triangles = shapes.map((s) => s.getAttribute('position').count / 3);
    expect(triangles[0]).toBeLessThanOrEqual(480);
    expect(triangles[1]).toBeLessThanOrEqual(130);
    expect(triangles[2]).toBeLessThanOrEqual(20);
  });

  it('have every number for every corner', () => {
    for (const shape of shapes) {
      const { count } = shape.getAttribute('position');
      for (const name of ['normal', 'aPart', 'aSpray']) {
        const list = shape.getAttribute(name);
        expect(list.count).toBe(count);
        expect(Array.from(list.array).every(Number.isFinite)).toBe(true);
      }
    }
  });
});

describe('the trees round the eye', () => {
  const { body } = voyage.findBody('proxima-b');
  const ctx = { shared: {}, glsl: (s: string) => s } as unknown as RenderContext;
  const air = airUniforms(GROUND_LOOKS['proxima-b']!.air, body.radius, new Vector3(0, 0, 1));
  const trees = new Trees(ctx, body, air, 3000, { value: new Vector4() });
  const camera = new PerspectiveCamera();
  // Over the middle of a square, where one of its trees stands.
  const square = 2 / 2 ** ground.groveLevel(body.radius);
  const over: voyage.Vec = [0, 0, 0];
  ground.directionOf(4, square / 2, square / 2, over);
  const ship = over.map((v) => v * (body.radius + 50)) as voyage.Vec;
  const show = () => trees.update(ship, 0, camera, 0.001, 0);
  const shown = (shape: number) =>
    trees.object.children.filter(
      (m) => m.visible && (m as Mesh<never, Material>).material.name.endsWith(`-${shape}`),
    ) as Mesh<InstancedBufferGeometry>[];

  it('are asked for near the ground only, nearest first', () => {
    trees.update([0, 0, body.radius + 50_000], 0, camera, 0.001, 0);
    expect([...trees.wanted()]).toHaveLength(0);
    show();
    const wanted = [...trees.wanted()];
    expect(wanted.length).toBeGreaterThan(60);
    expect(wanted.length).toBeLessThan(TREES.keep);
    expect(trees.missing).toBeGreaterThan(0);
  });

  it('go to the card only in the shapes that their distance asks for', () => {
    show();
    for (const { wish } of [...trees.wanted()]) {
      const { id } = wish;
      const d: [number, number, number] = [0, 0, 0];
      const size = 2 / 2 ** id.level;
      ground.directionOf(id.face, (id.x + 0.5) * size - 1, (id.y + 0.5) * size - 1, d);
      const middle = d.map((v) => v * body.radius) as [number, number, number];
      // A row of trees along the ground, 10 m apart.
      const place = Float32Array.from({ length: 120 }, (_, i) =>
        i % 4 === 0 ? (i / 4 - 15) * 10 : i % 4 === 3 ? 17 : 0,
      );
      trees.add(wish.key, { ...id, middle, place, nature: new Uint8Array(120) });
    }
    show();
    expect(trees.missing).toBe(0);
    TREES.shapes.forEach((end, shape) => {
      const meshes = shown(shape);
      expect(meshes.length).toBeGreaterThan(0);
      let count = 0;
      for (const mesh of meshes) {
        const list = mesh.geometry.getAttribute('aTree');
        const from = mesh.position.setFromMatrixPosition(mesh.matrix).multiplyScalar(METRES);
        for (let i = 0; i < mesh.geometry.instanceCount; i++, count++) {
          const far = Math.hypot(
            from.x + list.getX(i),
            from.y + list.getY(i),
            from.z + list.getZ(i),
          );
          expect(far).toBeLessThan(end + TREES.stale + 1);
        }
      }
      expect(count).toBeGreaterThan(0);
    });
    trees.rest();
    expect(shown(2)).toHaveLength(0);
  });
});
