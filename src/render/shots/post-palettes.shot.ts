import { Camera, Scene } from 'three';
import { PALETTES } from '../core/palettes';
import type { ShotDef } from '../core/types';
import { backgroundPlate } from './plate';

/** All eight palettes, 4 x 2: crimson indigo emerald amber / violet teal rose abyss. */
const shot: ShotDef = {
  id: 'post-palettes',
  expect: { minLuma: 0.05, maxLuma: 0.6, minCoverage: 0.95, maxClipped: 0.03 },
  setup({ ctx, present }) {
    const scene = new Scene();
    scene.add(
      backgroundPlate(
        ctx,
        `#include <noise>
        #include <palette>
        uniform vec3 uPalettes[40];
        void main() {
          vec2 grid = vUv * vec2(4.0, 2.0);
          vec2 tile = floor(grid);
          int id = int(tile.x) + 4 * int(1.0 - tile.y);
          vec3 stops[5];
          for (int i = 0; i < 5; i++) stops[i] = uPalettes[id * 5 + i];
          vec2 f = fract(grid);
          vec2 p = f * vec2(1.6, 1.8) + float(id) * 13.7;
          vec2 q = domainWarp(p, 0.9, 5);
          float cloud = fbm(q * 1.3, 6);
          float ribbon = ridgedFbm(q * vec2(0.9, 1.5) + 4.0, 5);
          float t = f.y * 0.75 + 1.1 * (cloud - 0.5);
          vec3 c = samplePalette(stops, 0.08 + 0.72 * smoothstep(0.0, 1.0, t));
          c *= 0.35 + 1.1 * cloud;
          float knot = pow(ribbon, 3.0) * smoothstep(0.35, 0.8, t);
          c += samplePalette(stops, 0.7) * knot * 1.2;
          c += stops[4] * pow(knot, 2.0) * 5.0;
          outColor = vec4(c, 1.0);
        }`,
        { uPalettes: { value: Object.values(PALETTES).flat() } },
      ),
    );
    present(scene, new Camera());
  },
};
export default shot;
