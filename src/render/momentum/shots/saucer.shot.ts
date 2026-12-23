import { Color, Euler, OrthographicCamera, Scene } from 'three';
import { momentum } from '@/sim';
import type { ShotDef } from '../../shots/types';
import { createFlightPose } from '../pose';
import { TumblingShip } from '../ship';

const TURN = Math.PI / 180;
/** Pitch, yaw and roll in degrees. The camera looks along -z, so without a turn it sees the tail. */
const VIEWS = [
  ...[
    [0, 0, 0],
    [0, 180, 0],
    [0, 90, 0],
    [0, -90, 0],
  ],
  ...[
    [90, 0, 0],
    [-90, 0, 0],
    [25, 30, 0],
    [-25, 215, 20],
  ],
] as const;

/** One saucer, in gas so thick, from eight sides: tail, nose, left turn, right turn, roof, belly, and two in between. */
const sheet = (id: string, mist: number): ShotDef => ({
  id,
  expect: { minLuma: 0.01, maxLuma: 0.6, minCoverage: 0.05 },
  setup(shot) {
    const scene = new Scene();
    scene.background = new Color(0.01, 0.012, 0.03);
    const high = 24;
    const wide = (high * shot.width) / shot.height;
    const camera = new OrthographicCamera(-wide / 2, wide / 2, high / 2, -high / 2, 0.1, 200);
    camera.position.z = 100;
    camera.updateMatrixWorld();
    const s = momentum.createFlight(momentum.makeLeg(3), 0.8);
    s.mist = mist;
    VIEWS.forEach(([pitch, yaw, roll], i) => {
      const ship = new TumblingShip(shot.ctx, 4);
      const pose = createFlightPose();
      pose.position.set(((i % 4) - 1.5) * (wide / 4), i < 4 ? high / 4 : -high / 4, 0);
      pose.attitude.setFromEuler(new Euler(pitch * TURN, yaw * TURN, roll * TURN, 'XYZ'));
      scene.add(ship.object);
      // The view asks for a camera with depth, and only its place matters here.
      const eye = camera as unknown as Parameters<TumblingShip['update']>[2];
      for (let k = 0; k < 20; k++) ship.update(s, pose, eye, 10 + k / 60, 1 / 60);
    });
    shot.present(scene, camera);
  },
});

export default [sheet('saucer-sheet', 0), sheet('saucer-scoop', 1)];
