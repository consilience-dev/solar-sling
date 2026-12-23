import {
  BufferGeometry,
  type Color,
  Float32BufferAttribute,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  RingGeometry,
  Scene,
  Shape,
  ShapeGeometry,
} from 'three';
import { toOverlay } from '../core/overlay';
import { GAME_COLORS, PALETTES } from '../core/palettes';
import type { ShotDef } from '../core/types';
import { backgroundPlate } from './plate';

/** Gameplay marks over a painted field that runs from dark to blown-out. Left ring is flat, right ring glows. */
const shot: ShotDef = {
  id: 'post-overlay',
  expect: { minLuma: 0.1, maxLuma: 0.85, minCoverage: 0.95, maxClipped: 0.35 },
  setup({ ctx, present, width, height }) {
    const aspect = width / height;
    const camera = new OrthographicCamera(-aspect, aspect, 1, -1, -1, 1);
    const scene = new Scene();
    scene.add(
      backgroundPlate(
        ctx,
        `#include <noise>
        #include <palette>
        uniform vec3 uStops[5];
        void main() {
          vec2 q = domainWarp(vUv * vec2(3.2, 1.8), 0.7, 5);
          float n = fbm(q, 6);
          vec3 c = samplePalette(uStops, 0.1 + 0.8 * n) * 0.8;
          outColor = vec4(c * exp2(5.0 * vUv.x - 1.5), 1.0);
        }`,
        { uStops: { value: PALETTES.rose } },
      ),
    );
    const paint = (color: Color, strength: number) =>
      new MeshBasicMaterial({ color: color.clone().multiplyScalar(strength) });
    for (let i = 0; i < 4; i++) {
      const strength = i % 2 === 0 ? 1 : 2.5;
      for (const radius of [0.26, 0.285]) {
        const ring = new Mesh(
          new RingGeometry(radius, radius + 0.006, 160),
          paint(GAME_COLORS.anchor, strength),
        );
        ring.position.set(-1.3 + i * 0.87, 0.45, 0);
        scene.add(toOverlay(ring));
      }
    }
    const colors = Object.values(GAME_COLORS);
    const arrow = new Shape();
    arrow.moveTo(0.05, 0);
    arrow.lineTo(-0.04, 0.04);
    arrow.lineTo(-0.02, 0);
    arrow.lineTo(-0.04, -0.04);
    colors.forEach((color, i) => {
      const mark = new Mesh(new ShapeGeometry(arrow), paint(color, 1.8));
      mark.position.set(-1.6 + i * 0.32, -0.15, 0);
      scene.add(toOverlay(mark));
    });
    for (let i = 0; i < 6; i++) {
      const line = new BufferGeometry();
      const y = -0.4 - i * 0.09;
      line.setAttribute(
        'position',
        new Float32BufferAttribute([-1.7, y, 0, 1.7, y + 0.03 * i, 0], 3),
      );
      const color = colors[i * 2]!.clone();
      scene.add(toOverlay(new Line(line, new LineBasicMaterial({ color }))));
    }
    present(scene, camera);
  },
};
export default shot;
