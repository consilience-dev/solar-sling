import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { ShotDef } from '../../shots/types';
import { develop, solid } from './develop';
import { CALM, DREAD, FURY, head, type Mood } from './head';
import { person, RUN } from './person';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** The head by itself, in plain light, to judge it by. */
const bust = (id: string, eye: [number, number, number], mood: Mood = CALM): ShotDef => ({
  id,
  width: 1440,
  height: 1440,
  async setup(s) {
    const scene = new Scene();
    scene.add(solid(head('partner', { ...mood, look: v(0, 0, 1) })));
    const camera = new PerspectiveCamera(22, 1, 0.05, 50);
    camera.position.set(...eye);
    camera.lookAt(0, -0.025, 0);
    await develop(s, {
      ...{ scene, camera, middle: v(0, 0, 0), reach: 0.3, samples: 64 },
      lamps: [
        { kind: 'sun', from: v(-0.8, 0.6, 0.8), spread: 0.25, color: new Color(2.6, 2.4, 2.2) },
        { kind: 'sun', from: v(1, 0.3, -0.7), spread: 0.2, color: new Color(2.4, 0.4, 0.3) },
        { kind: 'sky', color: (w, c) => c.setRGB(0.3, 0.34, 0.42).multiplyScalar(0.6 + 0.4 * w.y) },
      ],
      back: 'vec3 back(vec3 o, vec3 d) { return vec3(0.03, 0.035, 0.045) + 0.5 * smoothstep(0.8, 0.95, dot(d, normalize(vec3(-0.8, 0.6, 0.8)))); }',
      bloom: 0.3,
    });
  },
});
const stand = (id: string, eye: [number, number, number]): ShotDef => ({
  id,
  width: 1080,
  height: 1440,
  async setup(s) {
    const scene = new Scene();
    scene.add(solid(person(RUN)));
    const camera = new PerspectiveCamera(32, 0.75, 0.05, 50);
    camera.position.set(...eye);
    camera.lookAt(0, 0.95, 0);
    await develop(s, {
      ...{ scene, camera, middle: v(0, 0.95, 0), reach: 1.2, samples: 64 },
      lamps: [
        { kind: 'sun', from: v(-0.8, 0.8, 0.8), spread: 0.2, color: new Color(3.4, 3.2, 3.0) },
        { kind: 'sun', from: v(1, 0.4, -0.7), spread: 0.2, color: new Color(5, 0.8, 0.5) },
        { kind: 'sky', color: (w, c) => c.setRGB(0.4, 0.45, 0.55).multiplyScalar(0.6 + 0.4 * w.y) },
      ],
      back: 'vec3 back(vec3 o, vec3 d) { return vec3(0.05, 0.055, 0.07); }',
      bloom: 0.3,
    });
  },
});
export default [
  stand('story-body-front', [-0.5, 1.25, 3.4]),
  stand('story-body-side', [-3.4, 1.2, 1.6]),
  bust('story-head-front', [0.02, 0, 0.95]),
  bust('story-head-side', [-0.72, 0.03, 0.62]),
  bust('story-head-dread', [0.12, -0.02, 0.94], DREAD),
  bust('story-head-fury', [-0.25, 0.02, 0.9], FURY),
];
