import {
  Color,
  DirectionalLight,
  InstancedMesh,
  Matrix4,
  PCFShadowMap,
  Quaternion,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { SHAPES } from '../../ship/study/shapes';
import type { ShotDef } from '../../shots/types';
import { type RockLook, rock } from './rock';
import { openView } from './view';

const LOOKS: Record<string, RockLook> = {
  stone: {
    ...{ low: new Color('#2e2722'), high: new Color('#a08c78'), dust: new Color('#8a6f58') },
    ...{ metal: 0.05, rough: 0.92, broken: 0.85, craters: 230 },
  },
  ore: {
    ...{ low: new Color('#17171f'), high: new Color('#5d5a68'), dust: new Color('#3a3038') },
    ...{ metal: 0.75, rough: 0.42, broken: 1, craters: 60, vein: new Color(4.2, 1.5, 0.25) },
  },
  ice: {
    ...{ low: new Color('#2f5f86'), high: new Color('#dcecf4'), dust: new Color('#8a7f86') },
    ...{ metal: 0, rough: 0.3, broken: 1, craters: 110, vein: new Color(0.1, 0.9, 1.6) },
  },
};
const TUNING = {
  eye: [2600, 420, 3300],
  to: [900, 350, 0],
  fov: 44,
  small: 700,
  mirrors: 1.1,
} as const;

const shot = (name: string, look: RockLook): ShotDef => ({
  id: `rock-study-${name}`,
  width: 2560,
  height: 1440,
  expect: { minLuma: 0.01, maxLuma: 0.8 },
  async setup(s) {
    s.renderer.shadowMap.enabled = true;
    s.renderer.shadowMap.type = PCFShadowMap;
    const eye = new Vector3(...TUNING.eye);
    const view = await openView(s, 'white-star', eye, new Vector3(...TUNING.to), TUNING.fov);
    const { scene, camera } = view;
    const sky = view.mirror();
    const at = (x: number, y: number, z: number) =>
      new Vector3(x, y, z).applyQuaternion(camera.quaternion).add(eye);
    // One huge rock, two farther off, and rubble between them.
    for (const [seed, size, place, fine] of [
      ['a', 21, at(15, -3.5, -52), 900],
      ['b', 15, at(-52, 13, -125), 420],
      ['c', 9, at(-24, -19, -84), 360],
      ['d', 13, at(44, 40, -170), 300],
    ] as const) {
      const r = rock(`${name}-${seed}`, fine, look);
      r.scale.setScalar(size);
      r.position.copy(place);
      // The ends of the ball, where its net is drawn together, stay out of sight above and below.
      r.rotation.set(0.25, size * 2, 0.2);
      view.dress(r, sky, TUNING.mirrors);
      scene.add(r);
    }
    const rng = makeRng(derive(0, `rubble-${name}`));
    for (let kind = 0; kind < 5; kind++) {
      const one = rock(`${name}-small-${kind}`, 72, { ...look, craters: 24 });
      view.dress(one, sky, TUNING.mirrors);
      const many = new InstancedMesh(one.geometry, one.material, TUNING.small / 5);
      const turn = new Quaternion();
      for (let i = 0; i < many.count; i++) {
        turn.set(rng.normal(), rng.normal(), rng.normal(), rng.normal()).normalize();
        const z = -rng.range(18, 190);
        const size = 0.09 / rng.range(0.035, 1) ** 0.95;
        const place = at(rng.range(-0.85, 0.85) * -z, rng.normal() * 0.13 * -z - 3, z);
        many.setMatrixAt(i, new Matrix4().compose(place, turn, new Vector3().setScalar(size)));
      }
      many.castShadow = many.receiveShadow = true;
      many.frustumCulled = false;
      scene.add(many);
    }
    const ship = SHAPES.saucer!();
    view.putShip(ship, new Vector3(-3.6, -1.1, -16), -0.75, -0.3);
    view.dress(ship, sky, 5);
    const sun = new DirectionalLight('#fff0dc', 5.5);
    sun.position.copy(at(-70, 62, -14));
    sun.target.position.copy(at(6, -2, -56));
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, {
      left: -55,
      right: 55,
      top: 55,
      bottom: -55,
      near: 1,
      far: 260,
    });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    const back = new DirectionalLight('#5b8dff', 1.3);
    back.position.copy(at(80, -10, -140));
    back.target = sun.target;
    scene.add(sun, sun.target, back);
    view.render();
  },
});

export default Object.entries(LOOKS).map(([name, look]) => shot(name, look));
