import { Quaternion, Vector3 } from 'three';
import { Collector } from '../collector';
import { Stream } from '../stream';
import { color, v3 } from './sheet';
import { makeStar } from './star.place';
import type { Kit, PlaceDef, Shown } from './types';

/** The ship's own Dyson sphere opens and drinks from the star. */
const TUNING = {
  /** When each thing begins and ends, s, and how long a round is. */
  round: 30,
  out: [0.5, 3],
  open: [2, 6.5],
  reach: [6, 9.5],
  charge: [9, 21],
  let: [20.5, 23],
  shut: [23, 26.5],
  back: [26, 28.5],
  /** In the axes of the camera: where the open sphere stands, and how large it is. */
  sphere: { at: [2.4, -1.5, -23], size: 3.9 },
  /** The way to the star's foot of the stream, as seen by the camera, and how high it bows, radii. */
  foot: [0.6, -0.1, -1],
  bow: { rise: 0.13, reach: 80, way: [0.7, 0.52, -0.42] },
  star: 900,
  ship: [-6, -2.6, -25],
} as const;

const share = (t: number, [from, to]: readonly [number, number]) => {
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
};

/** How far everything is at a time of the round. */
export function phase(time: number) {
  const { round, out, open, reach, charge, let: leave, shut, back } = TUNING;
  const t = time % round;
  return {
    out: share(t, out) - share(t, back),
    open: share(t, open) - share(t, shut),
    reach: share(t, reach),
    left: share(t, leave),
    charge: share(t, charge) * 0.85 + share(t, reach) * 0.15 - share(t, shut),
    drink: share(t, reach) - share(t, leave),
  };
}

function makeDrink(kit: Kit): Shown {
  const star = makeStar('star', kit);
  const { volume, clock } = kit;
  const fire = [color(2.6, 0.5, 0.09), color(3.4, 1.7, 0.6)] as const;
  const sphere = new Collector(fire, clock, volume);
  const stream = new Stream(
    {
      ...{ threads: 260, veils: 26, wide: [34, 1.15], turns: 1.6 },
      ...{ speed: 0.32, tint: fire, bright: 0.13 },
    },
    clock,
    volume,
  );
  const cable = new Stream(
    {
      ...{ threads: 36, veils: 3, wide: [0.5, 0.2], turns: 3 },
      ...{ speed: 0.9, tint: [color(0.5, 0.9, 2.6), color(1.6, 2.2, 3)], bright: 0.6 },
    },
    clock,
    volume,
  );
  const home = v3(TUNING.sphere.at);
  const [at, way, up, turn, spin] = [
    new Vector3(),
    new Vector3(),
    new Vector3(0, 1, 0),
    new Quaternion(),
    new Quaternion(),
  ];
  let began: number | null = null;
  star.object.add(sphere.object, stream.mesh, cable.mesh);
  return {
    ...star,
    ship: v3(TUNING.ship),
    parts: [...star.parts, sphere.object, stream.mesh, cable.mesh],
    setLevel(level) {
      began = null;
      star.setLevel(level);
    },
    update(frame) {
      star.update?.(frame);
      const { camera, time, mirror, ship, pixel } = frame;
      began ??= time;
      const now = phase(time - began);
      const { position: eye, quaternion: facing } = camera;
      at.copy(home).applyQuaternion(facing).add(eye);
      at.y += 0.12 * Math.sin(time * 0.7);
      at.lerpVectors(ship, at, now.out);
      way
        .set(...TUNING.bow.way)
        .normalize()
        .applyQuaternion(facing);
      sphere.object.position.copy(at);
      sphere.object.quaternion
        .copy(turn.setFromUnitVectors(up, way))
        .multiply(spin.setFromAxisAngle(up, time * 0.12));
      const size = TUNING.sphere.size * (0.35 + 0.65 * now.out);
      sphere.object.scale.setScalar(size);
      sphere.object.visible = now.out > 0.02;
      sphere.update(now.open, now.charge, now.drink, time, mirror);

      const [foot, rise, near, mouth] = stream.bow;
      // Where the look of the camera that way meets the star.
      foot
        .set(...TUNING.foot)
        .normalize()
        .applyQuaternion(facing);
      const middle = -eye.dot(foot);
      const off = eye.lengthSq() - middle * middle;
      const deep = Math.sqrt(Math.max(TUNING.star ** 2 - off, 0));
      foot.multiplyScalar(middle - deep).add(eye);
      rise.copy(foot).multiplyScalar(1 + TUNING.bow.rise);
      mouth.copy(at).addScaledVector(way, size * 0.35);
      near.copy(at).addScaledVector(way, TUNING.bow.reach);
      stream.show(now.left, now.reach, pixel);

      const [from, one, two, to] = cable.bow;
      to.copy(ship);
      from.lerpVectors(at, ship, Math.min(0.9, size / at.distanceTo(ship)));
      one.lerpVectors(from, ship, 0.35).addScaledVector(up, -0.7);
      two.lerpVectors(from, ship, 0.7).addScaledVector(up, 0.5);
      cable.show(0, now.open > 0.9 ? Math.min(1, now.charge * 6) : 0, pixel);
    },
  };
}

export default [
  { id: 'drink', name: 'Drinking from the star', order: 2.5, make: makeDrink },
] satisfies PlaceDef[];
