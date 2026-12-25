import {
  CubeCamera,
  type Group,
  HalfFloatType,
  LinearMipmapLinearFilter,
  type Mesh,
  MeshStandardMaterial,
  type Object3D,
  type PerspectiveCamera,
  PMREMGenerator,
  type Scene,
  type Texture,
  Vector3,
  WebGLCubeRenderTarget,
} from 'three';
import { defaultQuality } from '../../core/quality';
import type { ShotContext } from '../../shots/types';
import { exhibit } from '../exhibits';
import { openStage } from '../stage';

/** What the studies of round 3 share: a leg's real sky, a camera in it, and light from that sky for whatever is added. */
export async function openView(
  s: ShotContext,
  back: string,
  eye: Vector3,
  to: Vector3,
  fov: number,
) {
  const { game, stage } = await openStage(s.canvas, defaultQuality('high'), s.renderer);
  game.resize(s.width, s.height, 1);
  await stage.setSystem(exhibit(back).system());
  const nose = to.clone().sub(eye).normalize();
  const frame = { alpha: 1, dt: 0, time: 20 };
  const at = { position: eye.clone(), nose, up: new Vector3(0, 1, 0), speed: 0 };
  do stage.show(at, frame, false);
  while (!stage.isReady);
  const { scene, camera } = stage as unknown as { scene: Scene; camera: PerspectiveCamera };
  camera.position.copy(eye);
  camera.fov = fov;
  camera.near = 0.5;
  camera.updateProjectionMatrix();
  camera.lookAt(eye.clone().add(nose));
  camera.updateMatrixWorld();
  /** The sky as it stands in the scene now, for metal and rock to mirror. */
  const mirror = (): Texture => {
    const seen = new WebGLCubeRenderTarget(256, {
      ...{ type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter },
    });
    const cube = new CubeCamera(1, 200_000, seen);
    cube.position.copy(eye);
    scene.add(cube);
    cube.update(s.renderer, scene);
    scene.remove(cube);
    return new PMREMGenerator(s.renderer).fromCubemap(seen.texture).texture;
  };
  const dress = (o: Object3D, sky: Texture, k: number) =>
    o.traverse((part) => {
      const m = (part as Mesh).material;
      if (!(m instanceof MeshStandardMaterial)) return;
      m.envMap = sky;
      m.envMapIntensity = k;
    });
  /** The ship, small, to say how large everything is. `way` is in the camera's own axes. */
  const putShip = (ship: Group, way: Vector3, turn: number, roll: number) => {
    ship.position.copy(way.clone().applyQuaternion(camera.quaternion)).add(eye);
    ship.quaternion.copy(camera.quaternion);
    ship.rotateY(turn);
    ship.rotateZ(roll);
    scene.add(ship);
  };
  return { scene, camera, mirror, dress, putShip, render: () => game.render(frame) };
}
