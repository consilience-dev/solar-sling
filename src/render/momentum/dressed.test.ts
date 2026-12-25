import { type BufferGeometry, Mesh, type ShaderMaterial } from 'three';
import { expect, test } from 'vitest';
import type { Engines } from '../ship/engines';
import { SHAPES } from '../ship/study/shapes';
import { joined } from './dressed';

/** What a ship may cost. A study, so it is far from the budget of the race: 60 draws and 400,000 triangles for all. */
const MOST = { draws: 52, triangles: 320_000 };

const ship = SHAPES.ring!();
const engines = ship.userData.engines as Engines;
engines.object.removeFromParent();
const hull = joined(ship);
const meshes = hull.children.filter((o): o is Mesh => o instanceof Mesh);

test('a ship of many plates is drawn in few goes', () => {
  let triangles = 0;
  for (const { geometry } of meshes)
    triangles += (geometry.index ?? geometry.getAttribute('position')).count / 3;
  expect(meshes.length).toBeLessThanOrEqual(MOST.draws);
  expect(triangles).toBeLessThanOrEqual(MOST.triangles);
});

test('the light of the engines is few draws beside the hull, and lit adrift too', () => {
  expect(engines.mounts).toHaveLength(2);
  const drawn = engines.object.children.filter((o) => o instanceof Mesh);
  expect(drawn).toHaveLength(4);
  for (const { material } of drawn as Mesh<BufferGeometry, ShaderMaterial>[])
    expect(material.uniforms.uTime).toBe(engines.uniforms.uTime);
});
