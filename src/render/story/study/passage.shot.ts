import {
  Color,
  type Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Mesh as Quad,
  Scene,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import type { ShotDef } from '../../shots/types';
import { develop, type Lamp, solid } from './develop';
import { END, type Mood, passage } from './passage';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const spot = (at: Vector3, to: Vector3, color: Color, size: number, angle: number): Lamp => ({
  ...{ kind: 'spot', at, to, color, size, angle },
});

/** The inside of the home ship, empty: on a quiet day, and with the alarm on. */
const inside = (id: string, mood: Mood): ShotDef => ({
  id,
  width: 2560,
  height: 1440,
  async setup(s) {
    const scene = new Scene();
    const rng = makeRng(derive(0, 'story-passage'));
    const { hall, mirrored, beacons, middles } = passage(rng, mood);
    scene.add(solid(hall), solid(mirrored));
    const floor = hall.getObjectByName('floor') as Mesh;
    floor.receiveShadow = true;
    const pit = new Quad(
      new PlaneGeometry(8, 60).rotateX(-Math.PI / 2).translate(0, -5, -10),
      new MeshBasicMaterial({ color: '#000000' }),
    );
    scene.add(pit);
    const alarm = mood === 'alarm';
    const camera = new PerspectiveCamera(52, 16 / 9, 0.05, 400);
    camera.position.set(0.42, 1.42, 3.9);
    camera.lookAt(-0.12, 1.22, -4);
    const white = (k: number) =>
      alarm
        ? new Color(1, 0.13, 0.07).multiplyScalar(k * 0.2)
        : new Color(0.86, 0.95, 1.1).multiplyScalar(k);
    // One lamp for the light of each frame near the eye, one for the far ones, and what the floor throws back.
    const lamps: Lamp[] = [0, 1, 2, 4, 6].map((i) =>
      spot(v(0, 2.38, middles[i]!), v(0, 0, middles[i]! - 0.01), white(i < 3 ? 7 : 12), 0.35, 1.35),
    );
    lamps.push(
      spot(v(0, 0.12, 1.8), v(0, 2.5, 0.2), white(1.6), 0.8, 1.35),
      spot(v(0, 0.12, -4), v(0, 2.5, -5), white(2.6), 0.8, 1.35),
      spot(v(0, 1.4, END + 0.6), v(0, 1.2, -4), alarm ? new Color(46, 17, 5) : white(14), 0.5, 1.0),
      // The planet shines in at the windows.
      spot(
        v(-6, 0.6, -1.6),
        v(0.8, 1.5, -2.2),
        alarm ? new Color(30, 48, 80) : new Color(16, 26, 44),
        0.7,
        0.62,
      ),
    );
    for (const b of beacons.slice(0, 2))
      lamps.push(spot(b, v(-b.x * 0.4, 0.7, b.z - 0.8), new Color(9, 0.42, 0.2), 0.05, 1.2));
    await develop(s, {
      ...{ scene, camera, lamps, middle: v(0, 1.2, -4), reach: 12, samples: 99, mirrors: 0.5 },
      back: 'vec3 back(vec3 o, vec3 d) { vec3 c = farSky(d); vec4 p = planet(o, d, vec3(-560.0, -250.0, -420.0), 440.0, normalize(vec3(0.75, 0.55, -0.1))); return c * (1.0 - p.a) + p.rgb; }',
      studio: `vec3 lamps(vec3 d) { float roof = smoothstep(0.55, 0.9, d.y) * smoothstep(0.35, 0.1, abs(fract(d.z * 2.5) - 0.5)); return ${alarm ? 'vec3(0.5, 0.06, 0.04)' : 'vec3(1.5, 1.7, 2.0)'} * roof; }`,
      // The mirror image in the floor trembles from sample to sample, which makes it soft.
      each: (i) => {
        const a = i * 2.399963;
        const r = Math.sqrt(((i * 0.7548776662) % 1) + 0.02) * 0.02;
        mirrored.rotation.set(r * Math.sin(a), 0, r * Math.cos(a));
      },
      front: `vec4 front(vec3 o, vec3 d, float z) {
        // Thin air that the lamps show.
        vec3 light = vec3(0.0); const int N = 28; float far = min(z, 24.0), dt = far / float(N);
        float jig = 0.5 + 0.5 * hash3(vec3(gl_FragCoord.xy, 3.0)).x;
        for (int i = 0; i < N; i++) {
          vec3 p = o + d * (float(i) + jig) * dt; if (p.x < -1.7) break;
          float smoke = ${alarm ? '0.5 + 1.4 * max(0.0, fbm(p * vec3(1.3, 2.0, 0.9) + vec3(0.0, 0.0, 5.0), 4) + 0.2)' : '0.5'};
          vec3 l = ${alarm ? 'vec3(0.05, 0.007, 0.004)' : 'vec3(0.016, 0.020, 0.026)'};
          ${beacons
            .map(
              (b) =>
                `{ vec3 w = p - vec3(${b
                  .toArray()
                  .map((q) => q.toFixed(3))
                  .join()}); l += vec3(0.32, 0.018, 0.01) / (0.06 + dot(w, w)); }`,
            )
            .join('\n')}
          light += l * smoke * dt * ${alarm ? '0.07' : '0.35'};
        }
        return vec4(light, 0.0);
      }`,
      ...{ bloom: 0.55, exposure: alarm ? 1.0 : 0.9 },
    });
  },
});
export default [inside('story-passage', 'calm'), inside('story-passage-alarm', 'alarm')];
