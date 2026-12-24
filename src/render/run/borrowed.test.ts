import { Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Behind, Held } from './borrowed';

const draw = (mesh: Mesh, camera: PerspectiveCamera, look: () => void) => {
  const args = [null, null, camera, mesh.geometry, mesh.material, null] as unknown as Parameters<
    Mesh['onBeforeRender']
  >;
  mesh.onBeforeRender(...args);
  look();
  mesh.onAfterRender(...args);
};

it('draws a thing as far back as it has fallen, and leaves the camera and the thing as they were', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(3, 4, 5);
  camera.lookAt(20, -7, 1);
  camera.updateMatrixWorld();
  const before = [camera.matrixWorld.toArray(), camera.matrixWorldInverse.toArray()];
  const home = new Scene();
  const mesh = new Mesh();
  const calls: string[] = [];
  const own = () => calls.push('own');
  mesh.onBeforeRender = own;
  home.add(mesh);

  const behind = new Behind();
  behind.take([mesh]);
  expect(home.children).toHaveLength(0);
  const back = new Vector3(10, -200, 3000);
  behind.fall(back);
  const at = new Vector3(7, 8, 9);
  const wanted = at.clone().add(back).applyMatrix4(camera.matrixWorldInverse);
  draw(mesh, camera, () => {
    expect(at.clone().applyMatrix4(camera.matrixWorldInverse).distanceTo(wanted)).toBeLessThan(
      1e-9,
    );
    const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    expect(eye.distanceTo(camera.position.clone().sub(back))).toBeLessThan(1e-9);
  });
  expect([camera.matrixWorld.toArray(), camera.matrixWorldInverse.toArray()]).toEqual(before);

  behind.giveBack(home);
  expect(behind.isEmpty).toBe(true);
  expect(home.children).toEqual([mesh]);
  expect(mesh.onBeforeRender).toBe(own);
  expect(calls).toEqual(['own']);
});

it('draws a mark where it was on the screen, however the camera turns', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(1, 2, 3);
  camera.updateMatrixWorld();
  const mesh = new Mesh();
  const at = new Vector3(4, 5, -6);
  const stood = at.clone().applyMatrix4(camera.matrixWorldInverse);
  const held = new Held();
  held.hold(camera);
  held.take([mesh]);
  camera.position.set(100, 0, 0);
  camera.rotation.y = 1;
  camera.updateMatrixWorld();
  const moved = camera.matrixWorldInverse.toArray();
  draw(mesh, camera, () => {
    expect(at.clone().applyMatrix4(camera.matrixWorldInverse).distanceTo(stood)).toBeLessThan(1e-9);
  });
  expect(camera.matrixWorldInverse.toArray()).toEqual(moved);
});
