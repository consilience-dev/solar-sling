import * as THREE from 'three';
import { expect, it } from 'vitest';
import { gaze } from './gaze.js';

it('tells an eye where each camera that draws it stands, also the one behind a pane', () => {
  const head = new THREE.Group();
  head.position.set(0, 160, 30);
  const mesh = new THREE.Object3D();
  mesh.matrixAutoUpdate = false;
  mesh.matrix.compose(
    new THREE.Vector3(3, 2, 8),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.3, 0)),
    new THREE.Vector3(1.5, 1.5, 1.5),
  );
  head.add(mesh);
  const eye = { mesh, camL: { value: new THREE.Vector3() } };
  const seenBy = gaze({ THREE }, [eye]);
  // Behind his shoulder, and where the pane at z 48 puts that camera.
  for (const z of [-34, 2 * 48 + 34]) {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(-51, 160, z);
    camera.updateMatrixWorld();
    seenBy(camera);
    const world = eye.camL.value.clone().applyMatrix4(mesh.matrixWorld);
    expect(world.distanceTo(camera.position)).toBeLessThan(1e-9);
    // He looks along z: only the camera before his face sees the front of the eye.
    expect(Math.sign(eye.camL.value.z)).toBe(Math.sign(z));
  }
});
