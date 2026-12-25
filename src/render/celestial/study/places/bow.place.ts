import { BackSide, Mesh, ShaderMaterial, SphereGeometry, Vector3, type WebGLRenderer } from 'three';
import { setRelativity } from '../../../relativity/uniforms';
import { createLightspeed, type Lightspeed } from '../../lightspeed';
import { bowAt, LEVELS } from '../../lightspeed/trip';
import { v3, value } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** Pictures 16 and 17 in motion: two moments of one trip, from the sky at rest to near light speed and back. */
const TUNING = {
  fov: 74,
  ship: [0, -3.3, -21],
  /** Seconds, and the level reached then. Between two rows the speed changes softly. */
  trip: [
    [0, 0],
    [2, 0],
    [11, LEVELS.cloud],
    [18, LEVELS.cloud],
    [22, LEVELS.black],
    [30, LEVELS.black],
    [40, 0],
    [42, 0],
  ],
  /** Levels a second that count as a full push. */
  hard: 0.3,
  /** The painted sky is left out once this much of it is covered. */
  covered: 0.999,
} as const;

/** The level at a time of the trip, and how fast it changes, per second. */
export function tripAt(time: number): { level: number; change: number } {
  const { trip } = TUNING;
  const t = time % trip.at(-1)![0];
  const i = Math.max(
    1,
    trip.findIndex(([at]) => at > t),
  );
  const [[from, a], [to, b]] = [trip[i - 1]!, trip[i]!];
  const s = (t - from) / (to - from);
  return {
    level: a + (b - a) * s * s * (3 - 2 * s),
    change: ((b - a) * 6 * s * (1 - s)) / (to - from),
  };
}

/** What the metal of the ship mirrors: blue light ahead, the ring's gold, and red behind. */
function mirrored() {
  const uniforms = {
    ...{ uAhead: value(new Vector3(0, 0, -1)), uRing: value(1) },
    ...{ uCover: value(0), uCloud: value(0) },
  };
  const dome = new Mesh(
    new SphereGeometry(5000, 48, 24),
    new ShaderMaterial({
      ...{ side: BackSide, depthWrite: false, transparent: true, uniforms },
      vertexShader:
        'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uAhead; uniform float uRing, uCover, uCloud; varying vec3 vD;
        void main() {
          float x = acos(clamp(dot(normalize(vD), uAhead), -1.0, 1.0)) / uRing;
          float ring = exp(-pow((x - 1.0) / 0.13, 2.0));
          vec3 c = vec3(0.30, 0.58, 1.35) * (2.4 * exp(-x * x * 9.0) + 0.3 * exp(-x * 1.5)) + vec3(1.0, 0.45, 0.15) * ring * 0.8
            + vec3(0.30, 0.05, 0.03) * uCloud * smoothstep(1.0, 1.4, x) * exp(-max(x - 1.4, 0.0) * 0.6);
          gl_FragColor = vec4(c, uCover);
        }`,
    }),
  );
  dome.frustumCulled = false;
  dome.visible = false;
  return { dome, uniforms };
}

/** The three places show one and the same sky, which is painted once. */
let shared: Lightspeed | null = null;
function painted(renderer: WebGLRenderer): Lightspeed {
  if (shared) return shared;
  shared = createLightspeed();
  while (shared.prepare(renderer));
  return shared;
}

function makeBow({ renderer, ctx }: Kit, fixed?: number): Shown {
  const element = painted(renderer);
  const { dome, uniforms } = mirrored();
  const [ahead, way] = [new Vector3(0, 0, -1), new Vector3()];
  const right = new Vector3(1, 0, 0);
  let started: number | null = null;
  let now = { level: fixed ?? 0, change: 0 };
  return {
    system: { name: 'white-star', isSeen: false },
    ...{ object: element.object, parts: element.object.children, fov: TUNING.fov },
    ...{ ship: v3(TUNING.ship), double: dome },
    get hasSky() {
      return bowAt(now.level).cover < TUNING.covered;
    },
    move(time, turn, camera) {
      started ??= time;
      if (fixed === undefined) now = tripAt(time - started);
      const bow = bowAt(now.level);
      uniforms.uAhead.value.copy(ahead);
      uniforms.uRing.value = bow.ring;
      uniforms.uCover.value = bow.cover;
      uniforms.uCloud.value = bow.cloud;
      camera.position.set(0, 0, 0);
      camera.up.set(0, 1, 0);
      camera.lookAt(
        way.copy(ahead).applyAxisAngle(right, turn.y).applyAxisAngle(camera.up, turn.x),
      );
    },
    update({ camera, time, dt }) {
      const { level, change } = now;
      // The painted sky is drawn together ahead by the same speed, until this one has taken its place.
      const beta = Math.tanh(level * Math.LN2);
      setRelativity(ctx.shared, way.copy(ahead).multiplyScalar(beta), camera.position, false);
      const push = Math.max(-1, Math.min(1, change / TUNING.hard));
      element.update({ level, push, ahead, camera, time, dt });
    },
    setLevel: (level) => element.setSimple(level === 'light'),
    dispose() {
      shared?.dispose();
      shared = null;
      dome.geometry.dispose();
      dome.material.dispose();
    },
  };
}

export default [
  { id: 'bow', name: 'Light speed', order: 5, make: (kit) => makeBow(kit) },
  { id: 'bowcloud', name: 'In the red cloud', order: 6, make: (kit) => makeBow(kit, LEVELS.cloud) },
  { id: 'bowblack', name: 'In the black', order: 7, make: (kit) => makeBow(kit, LEVELS.black) },
] satisfies PlaceDef[];
