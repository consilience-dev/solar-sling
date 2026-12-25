import { Vector3, type WebGLRenderer } from 'three';
import { setRelativity } from '../../../relativity/uniforms';
import { createLightspeed, type Lightspeed } from '../../lightspeed';
import { createMirrored } from '../../lightspeed/mirror';
import { bowAt, LEVELS } from '../../lightspeed/trip';
import { color, v3 } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** Pictures 16 and 17 in motion: two moments of one trip, from the sky at rest to near light speed and back. */
const TUNING = {
  fov: 74,
  ship: [0, -2.7, -15],
  /** The ring's gold on the ship's rear, in the axes of the camera. */
  glow: { from: [6, 14, 10], color: [2.4, 1.6, 1] },
  /** Seconds, and the level reached then. Between two rows the speed changes softly. */
  trip: [
    [0, 0],
    [2, 0],
    [13, LEVELS.cloud],
    [20, LEVELS.cloud],
    [24, LEVELS.black],
    [31, LEVELS.black],
    [42, 0],
    [44, 0],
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

/** The sky is painted once. */
let shared: Lightspeed | null = null;
function painted(renderer: WebGLRenderer): Lightspeed {
  if (shared) return shared;
  shared = createLightspeed();
  while (shared.prepare(renderer));
  return shared;
}

function makeBow({ renderer, ctx }: Kit): Shown {
  const element = painted(renderer);
  const mirrored = createMirrored();
  const [ahead, way] = [new Vector3(0, 0, -1), new Vector3()];
  const right = new Vector3(1, 0, 0);
  let started: number | null = null;
  let now = { level: 0, change: 0 };
  return {
    system: { name: 'white-star', isSeen: false },
    ...{ object: element.object, parts: element.object.children, fov: TUNING.fov },
    ...{ ship: v3(TUNING.ship), isStraight: true, double: mirrored.dome },
    light: {
      position: v3(TUNING.glow.from).multiplyScalar(1000),
      color: color(...TUNING.glow.color),
    },
    get hasSky() {
      return bowAt(now.level).cover < TUNING.covered;
    },
    move(time, turn, camera) {
      started ??= time;
      now = tripAt(time - started);
      mirrored.update(now.level, ahead);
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
      mirrored.dispose();
    },
  };
}

export default [
  { id: 'bow', name: 'Light speed', order: 5, make: (kit) => makeBow(kit) },
] satisfies PlaceDef[];
