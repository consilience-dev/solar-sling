import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { createRocks, type FieldSpec, type Rocks, SHAPES } from '../../rocks';
import { v3 } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** Picture 8 in motion: a field of stone asteroids that tumble in hard sunlight, throw shadows on each other, and are flown through. */
const TUNING = {
  eye: [2600, 420, 3300],
  to: [900, 350, 0],
  fov: 44,
  ship: [-7.6, -2.6, -34],
  /** The camera's sway begins here, s, so that the first picture is the one that was liked. */
  start: 8,
  sway: 0.2,
  belt: {
    from: [0, 0, 0],
    /** m/s, and how the eye wanders about its way: how far, m, and how fast, rad/s. */
    speed: 95,
    wander: { side: 9, over: 6, at: 0.23, tilt: 0.05 },
    wide: 13,
    fov: 58,
    ship: [0, -3.4, -20],
  },
  sun: { color: '#fff0dc', bright: 1.9, warmth: 5600, from: [-76, 64, 42] },
  back: { color: '#5b8dff', bright: 0.42, from: [74, -8, -84] },
  sky: { up: [0.012, 0.02, 0.046], down: [0.02, 0.012, 0.03] },
} as const;

const COLORS = {
  low: new Color('#2e2722'),
  high: new Color('#a08c78'),
  dust: new Color('#8a6f58'),
};

const { large, rubble } = SHAPES;
/** The rubble round every large rock. */
const COMPANY = { many: 40, size: [0.015, 0.16], shapes: rubble } as const;
const KINDS: FieldSpec['kinds'] = [
  { size: [0.08, 0.3], many: 1400, reach: 130, high: 70, shapes: rubble },
  { size: [0.3, 1.2], many: 1400, reach: 420, high: 130, shapes: rubble },
  { size: [1.2, 5], many: 700, reach: 1300, high: 260, shapes: rubble },
  {
    ...{ size: [6, 26], many: 60, reach: 2200, high: 330, shapes: large },
    company: COMPANY,
  },
];

/** The light of the picture, for a view that looks along `facing`. */
function lightFor(facing: Quaternion) {
  const { sun, back, sky } = TUNING;
  const way = (a: readonly [number, number, number]) => v3(a).applyQuaternion(facing);
  return {
    ...{ toSun: way(sun.from), sun: new Color(sun.color).multiplyScalar(sun.bright) },
    ...{ sunK: sun.warmth, toBack: way(back.from) },
    back: new Color(back.color).multiplyScalar(back.bright),
    ...{ skyUp: new Color(...sky.up), skyDown: new Color(...sky.down) },
  };
}
const rest = () => new Promise((go) => setTimeout(go));

function shown(ctx: Kit['ctx'], rocks: Rocks, toSun: Vector3) {
  return {
    ...{ system: { name: 'white-star', isSeen: true }, hasSun: true, hasSky: true },
    ...{ object: rocks.object, parts: [rocks.object] },
    light: {
      position: toSun.clone().multiplyScalar(1e4),
      color: new Color(TUNING.sun.color),
    },
    update: ({ camera, time }) => rocks.update(camera, time, ctx.shared.uResolution.value.y),
    prepare: () => rocks.prepare(),
    setLevel() {},
    dispose: () => rocks.dispose(),
  } satisfies Partial<Shown>;
}

/** The view of the picture. */
async function makeRocks({ ctx }: Kit): Promise<Shown> {
  const { eye, to, fov, sway } = TUNING;
  const from = v3(eye);
  const frame = new Matrix4().lookAt(from, v3(to), new Vector3(0, 1, 0));
  const facing = new Quaternion().setFromRotationMatrix(frame);
  const at = (x: number, y: number, z: number) => {
    const p = new Vector3(x, y, z).applyQuaternion(facing).add(from);
    return [p.x, p.y, p.z] as const;
  };
  const light = lightFor(facing);
  const rocks = await createRocks(ctx, {
    field: {
      ...{ seed: 8, level: from.y, kinds: KINDS, company: COMPANY },
      placed: [
        { at: at(15, -3.5, -52), size: 21, shape: 0 },
        { at: at(-52, 13, -125), size: 15, shape: 1 },
        { at: at(-24, -19, -84), size: 9, shape: 2 },
        { at: at(44, 40, -170), size: 13, shape: 1 },
      ],
    },
    ...{ light, colors: COLORS, rest },
  });
  const middle = new Vector3(...at(6, -2, -56));
  const up = new Vector3(0, 1, 0).applyQuaternion(facing);
  const right = new Vector3(1, 0, 0).applyQuaternion(facing);
  const q = new Quaternion();
  return {
    ...shown(ctx, rocks, light.toSun),
    ...{ fov, ship: v3(TUNING.ship) },
    move(time, turn, camera) {
      const a = -sway * Math.sin((time - TUNING.start) * 0.11) + turn.x;
      camera.position
        .copy(from)
        .sub(middle)
        .applyAxisAngle(up, a)
        .applyAxisAngle(right, -turn.y * 0.6)
        .multiplyScalar(1 - 0.12 * Math.sin(time * 0.09))
        .add(middle);
      camera.up.copy(up);
      camera.quaternion
        .setFromAxisAngle(right, -turn.y * 0.6)
        .multiply(q.setFromAxisAngle(up, a))
        .multiply(facing);
    },
  };
}

/** A flight through the belt, past rocks of every size. */
async function makeBelt({ ctx }: Kit): Promise<Shown> {
  const { from, speed, wander, wide, fov, ship } = TUNING.belt;
  const ahead = v3(TUNING.to).sub(v3(TUNING.eye)).setY(0).normalize();
  const start = v3(TUNING.eye).add(v3(from));
  const facing = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), ahead);
  const light = lightFor(facing);
  const rocks = await createRocks(ctx, {
    field: {
      ...{ seed: 21, level: start.y, kinds: KINDS },
      way: { from: [start.x, start.y, start.z], along: [ahead.x, ahead.y, ahead.z], wide },
    },
    ...{ light, colors: COLORS, rest },
  });
  const right = new Vector3(1, 0, 0).applyQuaternion(facing);
  const [q, side] = [new Quaternion(), new Vector3()];
  const up = new Vector3(0, 1, 0);
  return {
    ...shown(ctx, rocks, light.toSun),
    ...{ fov, ship: v3(ship) },
    move(time, turn, camera) {
      const a = wander.at * time;
      camera.position
        .copy(start)
        .addScaledVector(ahead, speed * time)
        .addScaledVector(right, wander.side * Math.sin(a))
        .addScaledVector(up, wander.over * Math.sin(a * 1.31));
      camera.up.copy(up);
      camera.quaternion
        .setFromAxisAngle(up, turn.x - wander.tilt * Math.cos(a))
        .multiply(facing)
        .multiply(q.setFromAxisAngle(side.set(1, 0, 0), -turn.y))
        .multiply(q.setFromAxisAngle(side.set(0, 0, 1), -wander.tilt * 2 * Math.cos(a)));
    },
  };
}

export default [
  { id: 'rocks', name: 'Asteroids', order: 0, make: makeRocks },
  { id: 'belt', name: 'Fly the asteroids', order: 0.5, make: makeBelt },
] satisfies PlaceDef[];
