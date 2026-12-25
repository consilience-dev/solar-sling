import { Color, DirectionalLight, type IUniform, Vector3 } from 'three';
import { SHAPES } from '../../ship/study/shapes';
import type { ShotDef } from '../../shots/types';
import bowFrag from './bow.frag.glsl?raw';
import holeFrag from './hole.frag.glsl?raw';
import { sheet } from './sheet';
import { openView } from './view';

/** Round 4 of the look: the black hole, and the sky close to the speed of light. */
const TUNING = { eye: [2600, 420, 3300], to: [6000, 420, 6000], mirrors: 5 } as const;
const value = <T>(v: T): IUniform<T> => ({ value: v });

interface Scene {
  fov: number;
  frag: string;
  own: (forward: Vector3, right: Vector3, up: Vector3) => Record<string, IUniform>;
  ship: [at: [number, number, number], turn: number, roll: number];
}

const hole = (inner: Color, mid: Color, outer: Color, jets: number, high: number): Scene => ({
  fov: 46,
  frag: holeFrag,
  own: (forward, right, up) => {
    const axis = up
      .clone()
      .addScaledVector(right, 0.13)
      .addScaledVector(forward, -high)
      .normalize();
    const eye = forward.clone().multiplyScalar(-24).addScaledVector(right, -2.5);
    return {
      ...{ uEye: value(eye), uUp: value(axis), uJets: value(jets) },
      ...{ uIn: value(inner), uMid: value(mid), uOut: value(outer) },
    };
  },
  ship: [[-3.7, -2.3, -12], -0.55, -0.2],
});
const bow = (ring: number, cloud: number): Scene => ({
  fov: 74,
  frag: bowFrag,
  own: (forward) => ({ uAhead: value(forward), uRing: value(ring), uCloud: value(cloud) }),
  ship: [[0, -1.05, -7], 0, 0],
});

const SCENES: Record<string, Scene> = {
  'hole-gold': hole(
    ...([
      new Color(1.5, 1.2, 0.82),
      new Color(1.35, 0.68, 0.26),
      new Color(0.75, 0.2, 0.06),
    ] as const),
    ...([0, 0.085] as const),
  ),
  'hole-color': hole(
    ...([
      new Color(1.3, 1.3, 1.25),
      new Color(1.45, 0.52, 0.2),
      new Color(0.75, 0.08, 0.42),
    ] as const),
    ...([1, 0.2] as const),
  ),
  'bow-cloud': bow(0.52, 1),
  'bow-black': bow(0.36, 0.1),
};

const shot = ([name, def]: [string, Scene]): ShotDef => ({
  id: `deep-study-${name}`,
  width: 2560,
  height: 1440,
  expect: { minLuma: 0.003, maxLuma: 0.8 },
  async setup(s) {
    const eye = new Vector3(...TUNING.eye);
    const view = await openView(s, 'white-star', eye, new Vector3(...TUNING.to), def.fov);
    const { scene, camera } = view;
    const axis = (x: number, y: number, z: number) =>
      new Vector3(x, y, z).applyQuaternion(camera.quaternion);
    const ship = SHAPES.saucer!();
    view.dress(ship, view.mirror(), TUNING.mirrors);
    view.putShip(ship, new Vector3(...def.ship[0]), def.ship[1], def.ship[2]);
    scene.add(sheet(def.frag, camera, def.own(axis(0, 0, -1), axis(1, 0, 0), axis(0, 1, 0))));
    const rim = new DirectionalLight('#9cc4ff', 5);
    rim.position.copy(ship.position).add(axis(0.4, 1.4, -1.6));
    rim.target = ship;
    scene.add(rim);
    view.render();
  },
});

export default Object.entries(SCENES).map(shot);
