import {
  type Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Mesh as Quad,
  Scene,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import type { ShotDef } from '../../shots/types';
import { type View, v } from './crew-view';
import { develop, solid } from './develop';
import { guestsFor } from './guests';
import { passage } from './passage';
import { BURST, FIRE, RUN_VIEWS, runLamps } from './run-view';
import { sparks } from './scatter';

const at = (p: ReturnType<typeof v>) =>
  `vec3(${p
    .toArray()
    .map((q) => q.toFixed(3))
    .join()})`;

/** The crew runs through the six-sided passage with fire behind. The people come from tools/people. */
const run = (id: string, view: View): ShotDef => ({
  id,
  width: 2560,
  height: 1440,
  async setup(s) {
    const scene = new Scene();
    const { hall, mirrored, beacons } = passage(makeRng(derive(0, 'story-passage')), 'alarm');
    scene.add(solid(hall), solid(mirrored));
    (hall.getObjectByName('floor') as Mesh).receiveShadow = true;
    scene.add(
      new Quad(
        new PlaneGeometry(8, 60).rotateX(-Math.PI / 2).translate(0, -5, -10),
        new MeshBasicMaterial({ color: '#000000' }),
      ),
    );
    const rng = makeRng(derive(0, 'story-run'));
    scene.add(sparks(rng, 380, BURST, 1.7, 0.0035, v(-0.15, -1.3, 0.2)));
    const guests = await guestsFor(id, scene);
    const camera = new PerspectiveCamera(view.fov, 16 / 9, 0.05, 400);
    camera.position.copy(view.eye);
    camera.up.copy(view.up);
    camera.lookAt(view.at);
    await develop(s, {
      ...{ scene, camera, middle: v(0, 1.2, -4), reach: 12, samples: 88, mirrors: 0.5 },
      ...(guests ? { layer: guests } : {}),
      lamps: runLamps(beacons),
      back: 'vec3 back(vec3 o, vec3 d) { vec3 c = farSky(d); vec4 p = planet(o, d, vec3(-560.0, -250.0, -420.0), 440.0, normalize(vec3(0.75, 0.55, -0.1))); return c * (1.0 - p.a) + p.rgb; }',
      studio:
        'vec3 lamps(vec3 d) { float roof = smoothstep(0.55, 0.9, d.y) * smoothstep(0.35, 0.1, abs(fract(d.z * 2.5) - 0.5)); return vec3(0.5, 0.06, 0.04) * roof; }',
      each: (i) => {
        const a = i * 2.399963;
        const r = Math.sqrt(((i * 0.7548776662) % 1) + 0.02) * 0.02;
        mirrored.rotation.set(r * Math.sin(a), 0, r * Math.cos(a));
      },
      front: `vec4 front(vec3 o, vec3 d, float z) {
        // Smoke that thickens towards the fire, and shows the lamps.
        vec3 light = vec3(0.0); const int N = 32; float far = min(z, 22.0), dt = far / float(N), through = 1.0;
        float jig = 0.5 + 0.5 * hash3(vec3(gl_FragCoord.xy, 3.0)).x;
        for (int i = 0; i < N; i++) {
          vec3 p = o + d * (float(i) + jig) * dt; if (p.x < -1.7) break;
          float smoke = 0.35 + 1.4 * max(0.0, fbm(p * vec3(1.3, 2.0, 0.9) + vec3(0.0, 0.0, 5.0), 4) + 0.12 + 0.1 * p.y);
          smoke *= 0.03 * smoothstep(0.6, -2.5, p.z) + 0.05 * smoothstep(-3.0, -14.0, p.z);
          vec3 l = vec3(0.05, 0.009, 0.006);
          ${beacons.map((b) => `{ vec3 w = p - ${at(b)}; l += vec3(0.9, 0.05, 0.03) / (0.06 + dot(w, w)); }`).join('\n')}
          { vec3 w = p - ${at(FIRE)}; l += vec3(1.0, 0.36, 0.09) * 7.0 / (1.0 + dot(w, w)); }
          { vec3 w = p - ${at(BURST)}; l += vec3(1.0, 0.6, 0.3) * 0.25 / (0.05 + dot(w, w)); }
          float a = 1.0 - exp(-smoke * dt * 2.0); light += through * a * l * 0.8; through *= 1.0 - a * 0.5;
        }
        vec4 fire = burst(o, d, z, ${at(FIRE)}, 2.4, -0.1, 6.0, vec3(0.0, 0.3, 0.6));
        vec4 c = over(vec4(fire.rgb * 1.1, fire.a), vec4(light, 1.0 - through));
        c.rgb += flare(o, d, z, ${at(BURST)}, 0.08, vec3(8.0, 5.8, 3.6));
        return c;
      }`,
      ...{ bloom: 0.55, exposure: 0.95 },
    });
  },
});
export default Object.entries(RUN_VIEWS).map(([id, view]) => run(id, view));
