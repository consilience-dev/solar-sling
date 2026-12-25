import { PerspectiveCamera, Scene, Vector3 } from 'three';
import type { ShotDef } from '../../shots/types';
import { createLightspeed } from '.';
import { LEVELS } from './trip';

/** The sky near light speed at the two speeds of the look, and on the way in, without the ship. */
const TUNING = { fov: 74, seconds: 6, frame: 0.1 } as const;

const shot = ([name, level, push]: readonly [string, number, number]): ShotDef => ({
  id: `lightspeed-${name}`,
  width: 1280,
  height: 720,
  expect: { minLuma: 0.003, maxLuma: 0.8 },
  setup({ renderer, present, width, height }) {
    const camera = new PerspectiveCamera(TUNING.fov, width / height, 0.5, 100);
    camera.updateMatrixWorld();
    const sky = createLightspeed();
    while (sky.prepare(renderer));
    sky.pixel.value = (2 * Math.tan((TUNING.fov * Math.PI) / 360)) / height;
    const ahead = new Vector3(0, 0, -1);
    for (let time = 0; time < TUNING.seconds; time += TUNING.frame)
      sky.update({ level, push, ahead, camera, time, dt: TUNING.frame });
    present(new Scene().add(sky.object), camera);
  },
});

export default (
  [
    ['in', 1.15, 1],
    ['cloud', LEVELS.cloud, 0],
    ['black', LEVELS.black, 0],
  ] as const
).map(shot);
