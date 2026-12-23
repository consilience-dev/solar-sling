import {
  CircleGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
} from 'three';
import { makeRng } from '@/core/prng';
import type { ShotDef } from '../core/types';
import { backgroundPlate } from './plate';

/** Points from 1 to 32 in brightness, coloured bars and a big warm sun: soft halos that keep their colour. */
const shot: ShotDef = {
  id: 'post-bloom',
  expect: { minLuma: 0.02, maxLuma: 0.4, minCoverage: 0.95, maxClipped: 0.08 },
  setup({ ctx, present, width, height, seed }) {
    const aspect = width / height;
    const camera = new OrthographicCamera(-aspect, aspect, 1, -1, -1, 1);
    const scene = new Scene();
    scene.add(
      backgroundPlate(
        ctx,
        'void main() { outColor = vec4(mix(vec3(0.004, 0.003, 0.016), vec3(0.014, 0.008, 0.045), vUv.y), 1.0); }',
      ),
    );
    const add = (mesh: Mesh, x: number, y: number) => {
      mesh.position.set(x, y, 0);
      scene.add(mesh);
    };
    const glow = (r: number, g: number, b: number, power: number) =>
      new MeshBasicMaterial({ color: new Color(r, g, b).multiplyScalar(power) });

    add(new Mesh(new CircleGeometry(0.2, 96), glow(1, 0.62, 0.25, 6)), -1.15, 0.25);
    for (let i = 0; i < 6; i++)
      add(
        new Mesh(new CircleGeometry(0.012, 24), glow(0.7, 0.85, 1, 2 ** i)),
        -0.55 + i * 0.4,
        0.62,
      );
    const bars: Array<[number, number, number]> = [
      [1, 0.12, 0.25],
      [1, 0.5, 0.1],
      [0.1, 1, 0.45],
      [0.08, 0.6, 1],
      [0.45, 0.15, 1],
      [1, 0.15, 0.75],
    ];
    bars.forEach(([r, g, b], i) => {
      add(new Mesh(new PlaneGeometry(0.03, 0.55), glow(r, g, b, 4)), -0.45 + i * 0.38, 0);
    });
    const rng = makeRng(seed);
    for (let i = 0; i < 160; i++) {
      const power = 0.4 + 12 * rng.float() ** 6;
      const size = 0.0022 + 0.003 * rng.float() ** 5;
      const warm = rng.float();
      const star = glow(0.7 + 0.3 * warm, 0.8, 1 - 0.45 * warm, power);
      add(
        new Mesh(new CircleGeometry(size, 10), star),
        rng.range(-aspect, aspect),
        rng.range(-1, -0.42),
      );
    }
    present(scene, camera);
  },
};
export default shot;
