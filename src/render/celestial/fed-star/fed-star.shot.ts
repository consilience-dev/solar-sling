import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import { map } from '@/sim';
import type { ShotDef } from '../../shots/types';
import { FedFace, FedGas } from '.';

/** The fed star of the catch test, alone, from where a pilot meets it. Its plane is level here. */

type Place = readonly [x: number, y: number, z: number];
interface Spot {
  eye: Place;
  to: Place;
  rim?: number;
  fov?: number;
  isIn?: boolean;
}

const RADIUS = 240;

const SPOTS: Record<string, Spot> = {
  afar: { eye: [-1500, 1500, 5200], to: [0, 0, 0], fov: 50 },
  over: { eye: [-310, 112, 914], to: [-300, 0, 0] },
  drop: { eye: [-305, 60, 494], to: [-300, 0, 0] },
  plane: { eye: [-300, 5, 74], to: [-300, 0, -200] },
  rise: { eye: [-230, 5, 228], to: [-60, 180, 0], rim: 490 },
  skim: { eye: [-900, 75, 900], to: [200, 40, -400] },
  out: { eye: [200, 30, -320], to: [1250, 200, -400] },
  inside: { eye: [-900, 10, 900], to: [0, 0, 0], isIn: true },
};

const alone = ([name, spot]: [string, Spot]): ShotDef => ({
  id: `fed-star-${name}`,
  expect: { minLuma: 0.003, maxLuma: 0.8 },
  setup({ ctx, present, width, height }) {
    const { eye, to, rim = 640, fov = 75, isIn = false } = spot;
    const w = map.fedStar({
      ...{ x: 0, y: 0, z: 0, normal: [0, 1, 0], radius: RADIUS, mass: 147 * RADIUS * RADIUS },
      ...{ tesla: 10, rim, spin: 45, outer: 3600, slim: 40, middle: 2e-3, haze: 1e-10 },
    });
    const camera = new PerspectiveCamera(fov, width / height, 0.5, 200_000);
    camera.position.set(...eye);
    camera.lookAt(new Vector3(...to));
    camera.updateMatrixWorld();
    const [gas, face] = [new FedGas(ctx, w), new FedFace(ctx, w)];
    gas.update(isIn, 1, 20);
    face.update({ camera, time: 20 });
    const scene = new Scene();
    scene.background = new Color(0.012, 0.008, 0.03);
    scene.add(face.object, gas.object);
    present(scene, camera, { bloom: 0.75 });
  },
});

export default Object.entries(SPOTS).map(alone);
