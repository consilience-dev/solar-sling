import { Mesh, ShaderMaterial } from 'three';
import { expect, test } from 'vitest';
import type { Drive } from '../ship/study/hull';
import { SHAPES } from '../ship/study/shapes';
import { joined } from './dressed';

/** What a ship may cost. A study, so it is far from the budget of the race: 60 draws and 400,000 triangles for all. */
const MOST = { draws: 52, triangles: 320_000 };

const ship = SHAPES.ring!();
const hull = joined(ship);
const meshes = hull.children.filter((o): o is Mesh => o instanceof Mesh);

test('a ship of many plates is drawn in few goes', () => {
  let triangles = 0;
  for (const { geometry } of meshes)
    triangles += (geometry.index ?? geometry.getAttribute('position')).count / 3;
  expect(meshes.length).toBeLessThanOrEqual(MOST.draws);
  expect(triangles).toBeLessThanOrEqual(MOST.triangles);
});

test('every engine follows the one clock of the ship, so that it crackles adrift too', () => {
  const drive = ship.userData.drive as Drive;
  const moved = meshes.filter(
    ({ material }) => material instanceof ShaderMaterial && material.uniforms.uTime === drive.uTime,
  );
  // For each of the two: the fire, the lightning and three parts of the trail.
  expect(moved.length).toBeGreaterThanOrEqual(10);
});
