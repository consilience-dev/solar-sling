import { Group, PerspectiveCamera, Scene } from 'three';
import { derive, makeRng } from '@/core/prng';
import type { ShotDef } from '../../shots/types';
import { corridor } from './corridor';
import { BEACON, LAMPS, VIEWS, type View, v } from './crew-view';
import { develop, solid } from './develop';
import { enemyShip } from './enemy-ship';
import { guestsFor } from './guests';
import { person, RUN, RUN2 } from './person';
import { sparks } from './scatter';

/** Running for the hangar while the ship comes apart. */
const crew = (id: string, { eye, at, fov, up }: View): ShotDef => ({
  id,
  width: 2560,
  height: 1440,
  async setup(s) {
    const scene = new Scene();
    const rng = makeRng(derive(0, 'story-crew'));
    scene.add(solid(corridor(rng)));
    const guests = await guestsFor(id, scene);
    const hero = guests ? new Group() : person(RUN, 0.0036);
    hero.position.set(0.2, -0.02, 0);
    scene.add(solid(hero));
    for (const [pose, x, z, turn] of [
      [RUN2, -0.62, -3.6, 0.1],
      [RUN, 0.45, -6.6, -0.1],
    ] as const) {
      if (guests) break;
      const other = person(pose, 0.008, false);
      other.position.set(x, 0, z);
      other.rotation.y = turn;
      scene.add(solid(other));
    }
    const claw = enemyShip();
    claw.scale.setScalar(0.1);
    claw.position.set(-47, 10, -92);
    claw.rotation.set(0, 0.5, -0.1);
    scene.add(claw);
    scene.add(sparks(rng, 420, v(0.72, 2.32, -2.4), 1.7, 0.0035, v(-0.15, -1.3, 0.2)));
    scene.add(sparks(rng, 160, v(-1.1, 2.2, -6.5), 1.6, 0.005, v(0.3, -1.2, 0.2)));
    const camera = new PerspectiveCamera(fov, 16 / 9, 0.05, 400);
    camera.position.copy(eye);
    camera.up.copy(up);
    camera.lookAt(at);
    await develop(s, {
      ...{ scene, camera, middle: v(0, 1.2, -3), reach: 8, samples: 81, mirrors: 0.25 },
      ...(guests ? { layer: guests } : {}),
      lamps: LAMPS,
      back: `vec3 back(vec3 o, vec3 d) { vec3 c = farSky(d); vec4 p = planet(o, d, vec3(-190.0, -470.0, -640.0), 520.0, normalize(vec3(-0.6, 0.5, 0.5))); return c * (1.0 - p.a) + p.rgb; }`,
      front: `
      vec3 glowOf(vec3 p, vec3 l, vec3 aim, vec3 tint) {
        // A turning lamp: two beams, and a little to all sides.
        vec3 w = p - l; float r2 = dot(w, w); float a = dot(w / sqrt(r2), normalize(aim));
        return tint * (0.10 + 3.0 * pow(max(a, 0.0), 26.0) + 1.6 * pow(max(-a, 0.0), 26.0)) / (0.05 + r2);
      }
      vec4 front(vec3 o, vec3 d, float z) {
        vec4 c = vec4(0.0); float far = min(z, 19.0); const int N = 40; float dt = far / float(N);
        float jig = 0.5 + 0.5 * hash3(vec3(gl_FragCoord.xy, 3.0)).x; float through = 1.0; vec3 light = vec3(0.0);
        for (int i = 0; i < N; i++) {
          vec3 p = o + d * (float(i) + jig) * dt; if (p.x < -1.4) break;
          float smoke = 0.35 + 1.5 * max(0.0, fbm(p * vec3(1.5, 2.2, 1.0) + vec3(0.0, 1.0, 5.0), 4) + 0.12 + 0.12 * p.y);
          smoke *= 0.022 + 0.035 * smoothstep(-2.0, -14.0, p.z);
          vec3 l = glowOf(p, vec3(${BEACON[0]
            .toArray()
            .map((q) => q.toFixed(3))
            .join()}), vec3(-0.8, -0.25, -0.5), vec3(3.0, 0.16, 0.09))
            + glowOf(p, vec3(${BEACON[1]
              .toArray()
              .map((q) => q.toFixed(3))
              .join()}), vec3(0.9, -0.30, 0.45), vec3(6.0, 0.3, 0.16))
            + glowOf(p, vec3(${BEACON[2]
              .toArray()
              .map((q) => q.toFixed(3))
              .join()}), vec3(-0.9, -0.25, 0.4), vec3(6.0, 0.3, 0.16))
            + vec3(1.0, 0.36, 0.09) * 8.0 / (1.0 + dot(p - vec3(0.1, 1.3, -17.0), p - vec3(0.1, 1.3, -17.0)))
            + vec3(1.0, 0.6, 0.3) * 0.25 / (0.05 + dot(p - vec3(0.72, 2.3, -2.4), p - vec3(0.72, 2.3, -2.4)))
            + vec3(0.05, 0.012, 0.012);
          float a = 1.0 - exp(-smoke * dt * 2.2); light += through * a * l * 0.85; through *= 1.0 - a * 0.55;
        }
        vec4 fire = burst(o, d, z, vec3(0.1, 1.2, -17.2), 2.6, -0.1, 6.0, vec3(0.0, 0.3, 0.6));
        c = over(vec4(fire.rgb * 1.2, fire.a), vec4(light, 1.0 - through));
        c.rgb += flare(o, d, z, vec3(0.70, 2.31, -2.4), 0.10, vec3(9.0, 6.5, 4.0));
        return c;
      }`,
      ...{ bloom: 0.7, exposure: 0.85 },
    });
  },
});
export default Object.entries(VIEWS).map(([id, view]) => crew(id, view));
