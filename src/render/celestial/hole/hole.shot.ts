import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import { defaultQuality } from '../../core/quality';
import type { CruiseLayer } from '../../cruise/layers';
import type { ShotDef } from '../../shots/types';
import { exhibit } from '../exhibits';
import { openStage } from '../stage';
import { createHole, HOLE_LOOKS, type HoleLevel } from '.';

/** The black hole from where the pictures are taken, and from places where it is hardest to draw. */

type Spot = [
  away: number,
  high: number,
  look: keyof typeof HOLE_LOOKS,
  fov: number,
  aside?: number,
  level?: HoleLevel,
];

const SPOTS: Record<string, Spot> = {
  gold: [24, 0.12, 'gold', 46, 0.1],
  color: [24, 0.24, 'color', 46, 0.1],
  near: [7, 0.16, 'gold', 75, 0.3],
  light: [24, 0.24, 'color', 46, 0.1, 'light'],
  above: [20, 1.25, 'color', 60],
  flat: [16, 0.004, 'gold', 60],
  far: [260, 0.3, 'color', 30],
  beside: [5, 0.3, 'color', 100, 1.1],
};
const RADIUS = 400;

const place = ([away, high, , , aside = 0]: Spot) => {
  const eye = new Vector3(0, Math.sin(high), Math.cos(high)).multiplyScalar(away * RADIUS);
  const nose = eye
    .clone()
    .negate()
    .normalize()
    .applyAxisAngle(new Vector3(0, 1, 0), aside);
  return { eye, nose };
};

const alone = ([name, spot]: [string, Spot]): ShotDef => ({
  id: `live-hole-${name}`,
  width: 1920,
  height: 960,
  expect: { minLuma: 0.003, maxLuma: 0.8 },
  setup({ ctx, present, width, height }) {
    const { eye, nose } = place(spot);
    const camera = new PerspectiveCamera(spot[3], width / height, 0.5, 200_000);
    camera.position.copy(eye);
    camera.lookAt(nose.add(eye));
    camera.updateMatrixWorld();
    const hole = createHole(ctx, {
      ...{ look: HOLE_LOOKS[spot[2]], position: new Vector3(), radius: RADIUS, hasDebris: true },
      ...{ axis: new Vector3(0.1, 1, 0).normalize(), sky: 'study', skySize: 256 },
      level: spot[5],
    });
    const scene = new Scene();
    scene.background = new Color(0);
    scene.add(hole.object);
    hole.update({ camera, time: 20, dt: 0 });
    present(scene, camera, { bloom: 0.75 });
  },
});

/** The same in the flight: it bends the painted sky of a leg, and the ship is in front of it. */
const inFlight: ShotDef = {
  id: 'live-hole-flight',
  expect: { minLuma: 0.003, maxLuma: 0.8 },
  async setup(s) {
    const { game, stage } = await openStage(s.canvas, defaultQuality('high'), s.renderer);
    game.resize(s.width, s.height, 1);
    await stage.setSystem(exhibit('yellow-star').system());
    stage.system!.object.visible = false;
    const hole = createHole(stage.ctx, {
      ...{ look: HOLE_LOOKS.color, position: new Vector3(), radius: RADIUS, hasDebris: true },
      ...{ axis: new Vector3(0.1, 1, 0).normalize(), sky: 'game' },
    });
    stage.scene.add(hole.object);
    const { eye, nose } = place([14, 0.24, 'color', 0, 0.1]);
    const frame = { alpha: 1, dt: 0, time: 20 };
    do stage.show({ position: eye, nose, up: new Vector3(0, 1, 0), speed: 150 }, frame);
    while (!stage.isReady);
    const camera = stage.camera as PerspectiveCamera;
    hole.update({ camera, time: frame.time, dt: 0 });
    const layers: readonly CruiseLayer[] = stage.layers;
    for (const layer of layers) layer.prepare?.(frame);
    hole.prepare(layers, camera);
    game.render(frame);
  },
};

export default [...Object.entries(SPOTS).map(alone), inFlight];
