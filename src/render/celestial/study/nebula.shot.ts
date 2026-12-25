import { Vector3 } from 'three';
import { SHAPES } from '../../ship/study/shapes';
import type { ShotDef } from '../../shots/types';
import nebulaFrag from './nebula.frag.glsl?raw';
import { sheet } from './sheet';
import { openView } from './view';

const TUNING = { eye: [2600, 420, 3300], to: [6000, 900, 6000], fov: 52, mirrors: 5 } as const;

/** Round 3 of the look: the far sky, with detail down to the pixel. In the game it would be baked once for each leg. */
const shot = (name: string, kind: number, off: [number, number]): ShotDef => ({
  id: `nebula-study-${name}`,
  width: 2560,
  height: 1440,
  expect: { minLuma: 0.005, maxLuma: 0.8 },
  async setup(s) {
    const eye = new Vector3(...TUNING.eye);
    const view = await openView(s, 'white-star', eye, new Vector3(...TUNING.to), TUNING.fov);
    const { scene, camera } = view;
    const at = new Vector3(off[0], off[1], -1).normalize().applyQuaternion(camera.quaternion);
    const ship = SHAPES.saucer!();
    view.dress(ship, view.mirror(), TUNING.mirrors);
    view.putShip(ship, new Vector3(-4.2, -2.6, -12), -0.5, -0.25);
    scene.add(sheet(nebulaFrag, camera, { uKind: { value: kind }, uAt: { value: at } }));
    view.render();
  },
});

export default [
  shot('cloud', 0, [0.1, 0.04]),
  shot('ring', 1, [0.12, 0.04]),
  shot('galaxy', 2, [0.12, 0.05]),
];
