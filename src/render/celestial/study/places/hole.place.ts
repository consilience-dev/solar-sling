import { Group, Vector3 } from 'three';
import { createHole, HOLE_LOOKS } from '../../hole';
import { v3 } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** Pictures 14 and 15 in motion: a black hole with a turning disc (`celestial/hole`). */
const TUNING = {
  /** Of the horizon. The hole is this many times as far away as the camera is from it in radii. */
  radius: 400,
  ...{ away: 24, side: 2.5, fov: 46, round: 0.05, sway: 0.07 },
  /** It comes nearer and goes away again: by so much, and how fast, rad/s. */
  ...{ nearer: 9, breath: 0.14 },
  high: { gold: 0.085, color: 0.2 },
  ship: [-13, -8.2, -44],
} as const;

/** When the page begins, s. */
const START = 8;

function makeHole(kind: keyof typeof HOLE_LOOKS, { ctx }: Kit): Shown {
  const { away, side, fov, round, sway, radius, high, nearer, breath } = TUNING;
  const look = HOLE_LOOKS[kind];
  const position = new Vector3();
  const hole = createHole(ctx, {
    ...{ look, position, radius, sky: 'study', hasDebris: true },
    axis: new Vector3(0, 1, 0),
  });
  const object = new Group();
  object.add(hole.object);
  const [ahead, right, up] = [new Vector3(), new Vector3(), new Vector3()];
  return {
    system: { name: 'yellow-star', isSeen: false },
    ...{ object, parts: [hole.sheet], fov, ship: v3(TUNING.ship), hasSky: false },
    light: { position, color: look.mid },
    move(time, turn, camera) {
      const a = round * time + turn.x;
      const h = high[kind] + sway * Math.sin(time * 0.13) + turn.y * 0.6;
      ahead.set(Math.sin(a) * Math.cos(h), -Math.sin(h), -Math.cos(a) * Math.cos(h));
      right.set(Math.cos(a), 0, Math.sin(a));
      // Leaning a little, as in the picture.
      up.crossVectors(right, ahead).addScaledVector(right, -0.13).normalize();
      camera.position.set(0, 0, 0);
      camera.up.copy(up);
      camera.lookAt(ahead);
      const far = away - nearer * (0.5 - 0.5 * Math.cos(breath * (time - START)));
      position
        .copy(ahead)
        .multiplyScalar(far)
        .addScaledVector(right, (side * far) / away)
        .multiplyScalar(radius);
    },
    update: (frame) => hole.update(frame),
    setLevel: (level) => hole.setLevel(level),
    dispose: () => hole.dispose(),
  };
}

export default [
  { id: 'hole', name: 'Black hole', order: 3, make: (kit) => makeHole('color', kit) },
  { id: 'gold', name: 'Gold black hole', order: 4, make: (kit) => makeHole('gold', kit) },
] satisfies PlaceDef[];
