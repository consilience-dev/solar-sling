import {
  BoxGeometry,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
} from 'three';
import { SHAPES } from '../../ship/study/shapes';
import type { ShotDef } from '../../shots/types';
import { DressedHull } from '../dressed';
import { flight, type Take, tap } from './fly';

/** The screen of a MacBook, where the world has fewer pixels than the ship and the stars. */
const leaning: Take = {
  ...{ isFine: true, seconds: 1.5 },
  hands: (t) => ({ roll: tap(t, 0, 0.3), yaw: tap(t, 0.6, 0.9), thrust: t > 0.8 }),
};

/** A turn under thrust, whose trail swings into the picture, and a boost. */
const turning: Take = {
  ...{ isFine: true, isDressed: true, seconds: 2.2 },
  hands: (t) => ({ thrust: true, yaw: 0.8, roll: tap(t, 1, 1.4) }),
};
const boosting: Take = {
  ...{ isFine: true, isDressed: true },
  hands: (t) => ({ thrust: true, boost: t > 0.8, yaw: 0.3 }),
  after: { type: 'boost', seconds: 0.2 },
};

/** The hull is not in the picture of the world, but its shadow has to be, for the rocks of a system with a sun. */
const shadow: ShotDef = {
  id: 'sharp-hull-shadow',
  setup({ present, renderer, width, height }) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const scene = new Scene();
    const camera = new PerspectiveCamera(50, width / height, 0.5, 500);
    camera.position.set(0, 7, 14);
    camera.lookAt(0, -1, 0);
    camera.updateMatrixWorld();
    const sun = new DirectionalLight('#fff', 3);
    sun.position.set(8, 14, 6);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, far: 60 });
    sun.shadow.mapSize.set(1024, 1024);
    const floor = new Mesh(
      new BoxGeometry(30, 1, 30),
      new MeshStandardMaterial({ color: '#887766' }),
    );
    floor.position.y = -4;
    floor.receiveShadow = true;
    const hull = new DressedHull(SHAPES.saucer!, renderer);
    hull.setLights(false);
    scene.add(sun, floor, hull.object);
    hull.update(new Vector3(), new Quaternion(), false, 1, 0, undefined);
    hull.reflect(scene, new Set());
    present(scene, camera);
    const gl = renderer.getContext();
    /** How bright the floor is at a place on it. */
    const floorAt = (x: number, z: number): number => {
      const p = new Vector3(x, -3.5, z).project(camera);
      const pixel = new Uint8Array(4);
      const at = [(0.5 + 0.5 * p.x) * width, (0.5 + 0.5 * p.y) * height] as const;
      gl.readPixels(Math.round(at[0]), Math.round(at[1]), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel[0]!;
    };
    // The sun stands so that the middle of the hull shades a place 2 to the left and 1.5 to the back.
    const [dark, bright] = [floorAt(-2, -1.5 + 1), floorAt(-7, 4)];
    if (dark > bright / 2) throw new Error(`no shadow of the hull: ${dark} beside ${bright}`);
  },
};

export default [
  shadow,
  flight('fine-ship', leaning),
  flight('fine-hull', { ...leaning, isDressed: true }),
  flight('fine-engines-drift', { ...turning, hands: () => ({ yaw: 0.8 }) }),
  flight('fine-engines-turn', turning),
  flight('fine-engines-boost', { ...boosting, engines: 'storm' }),
  flight('fine-engines-aurora', { ...turning, engines: 'aurora' }),
  // The stone's edge goes across the ship and hides what is behind it, stars too.
  flight('fine-ship-behind', { ...leaning, blockedBy: 1 }),
  flight('fine-hull-behind', { ...leaning, isDressed: true, blockedBy: 1 }),
];
