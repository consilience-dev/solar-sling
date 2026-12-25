import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { derive, makeRng } from '@/core/prng';
import { createRocks, type FieldSpec, GROUND, groundShape, type Rocks, SHAPES } from '../../rocks';
import { heightAt } from '../../rocks/shape';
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
  /** A ring that goes past the star of the page, which is to the left (`look` turns the eye toward it, rad), through a belt of rocks. */
  belt: {
    ...{ radius: 5000, middle: [-3200, 0, 1400], level: 260, from: 0 },
    /** m/s, and how the eye wanders about its way: how far, m, and how fast, rad/s. */
    speed: 95,
    wander: { side: 9, over: 6, at: 0.23, tilt: 0.05, look: 0.22 },
    wide: 13,
    fov: 58,
    ship: [0, -3.4, -20],
    /** Huge ones that the way goes close by: how many round the ring, their size, m, and how near their ground is. */
    huge: { many: 26, size: [48, 96], near: [14, 60] },
  },
  /**
   * Over the ground of a huge one. The way is a ring round the line to the sun, so that the sun stands at the same
   * height all the way round, to one side, and shadows are always long.
   */
  skim: {
    ...{ size: 900, away: 4300, sun: 0.42, speed: 62, over: 20, fov: 62, ship: [0, -2.6, -19] },
    /** The way goes over the highest ground in so many metres before and behind, and is then smoothed. */
    smooth: 50,
    points: 1440,
    /** Boulders: how many, their size, m, how wide the band is, rad, and how deep they are in the ground. */
    boulders: { many: 14000, size: [0.25, 5], band: 0.2, sunk: 0.4 },
  },
  /** The ship's shadow. */
  hull: { radius: 3.6, flat: 0.28 },
  sun: { color: '#fff0dc', bright: 1.65, warmth: 5600, from: [-76, 64, 42] },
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
const RUBBLE: FieldSpec['kinds'] = [
  { size: [0.08, 0.3], many: 1400, reach: 130, high: 70, shapes: rubble },
  { size: [0.3, 1.2], many: 1400, reach: 420, high: 130, shapes: rubble },
];
const CROWD = { many: 110, size: [0.02, 0.2], shapes: rubble } as const;
/** Round the rocks of the picture there is room, as in it. */
const LOOSE: FieldSpec['kinds'] = [
  ...RUBBLE,
  { size: [1.2, 5], many: 700, reach: 1300, high: 260, shapes: rubble },
  { size: [6, 26], many: 60, reach: 2200, high: 330, shapes: large, company: COMPANY },
];
const DENSE: FieldSpec['kinds'] = [
  ...RUBBLE,
  { size: [1.2, 5], many: 1500, reach: 1100, high: 200, shapes: rubble },
  { size: [5, 14], many: 360, reach: 1200, high: 220, shapes: large },
  { size: [14, 38], many: 440, reach: 2400, high: 260, shapes: large },
  { size: [45, 110], many: 90, reach: 4800, high: 260, shapes: large },
];

/** In the sky of the huge one, well off its ground. */
const SKY_KINDS: FieldSpec['kinds'] = [
  { size: [14, 38], many: 160, reach: 2400, high: 1200, shapes: large },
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

function shown(ctx: Kit['ctx'], rocks: Rocks, toSun: Vector3, ship: Vector3) {
  const [at, up] = [new Vector3(), new Vector3()];
  return {
    ...{ system: { name: 'white-star', isSeen: true }, hasSun: true, hasSky: true },
    ...{ object: rocks.object, parts: [rocks.object] },
    ship,
    light: {
      position: toSun.clone().multiplyScalar(1e4),
      color: new Color(TUNING.sun.color),
    },
    update({ camera, time }) {
      at.copy(ship).applyQuaternion(camera.quaternion).add(camera.position);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      rocks.setShip(at, up, TUNING.hull.radius, TUNING.hull.flat);
      rocks.update(camera, time, ctx.shared.uResolution.value.y);
    },
    prepare: () => rocks.prepare(),
    setLevel: (now) => rocks.setLight(now === 'light'),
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
      ...{ seed: 8, level: from.y, kinds: LOOSE, company: CROWD },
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
    ...shown(ctx, rocks, light.toSun, v3(TUNING.ship)),
    fov,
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

/** A flight through the belt, past rocks of every size, with the star to the left. */
async function makeBelt({ ctx }: Kit): Promise<Shown> {
  const { radius, level, from, speed, wander, wide, fov, ship } = TUNING.belt;
  const up = new Vector3(0, 1, 0);
  const middle = new Vector3(...TUNING.belt.middle);
  const facing = new Quaternion();
  const face = (a: number) => facing.setFromAxisAngle(up, a);
  const light = lightFor(face(from));
  const rng = makeRng(derive(0, 'huge-rocks'));
  const { huge } = TUNING.belt;
  const placed = Array.from({ length: huge.many }, (_, i) => {
    const size = rng.range(...huge.size);
    const off = size + rng.range(...huge.near);
    // To the right, and rather below than above: from there the sunny side is seen.
    const lean = rng.range(-1.3, 0.7);
    const at = new Vector3(radius + off * Math.cos(lean), level + off * Math.sin(lean), 0)
      .applyAxisAngle(up, from + ((i + rng.range(0.35, 0.65)) / huge.many) * Math.PI * 2)
      .add(middle);
    return { at: [at.x, at.y, at.z] as const, size, shape: rng.int(0, large[1] - 1) };
  });
  const rocks = await createRocks(ctx, {
    field: {
      placed,
      company: COMPANY,
      seed: 21,
      level,
      kinds: DENSE,
      way: { middle: [middle.x, middle.z], radius, wide },
    },
    ...{ light, colors: COLORS, rest },
  });
  const [q, side] = [new Quaternion(), new Vector3()];
  const base = shown(ctx, rocks, light.toSun, v3(ship));
  return {
    ...base,
    fov,
    move(time, turn, camera) {
      const a = wander.at * time;
      const round = from + (speed / radius) * time;
      face(round);
      const now = lightFor(facing);
      rocks.setSun(now.toSun, now.toBack);
      base.light.position.copy(now.toSun).multiplyScalar(1e4);
      camera.position
        .set(radius + wander.side * Math.sin(a), level + wander.over * Math.sin(a * 1.31), 0)
        .applyAxisAngle(up, round)
        .add(middle);

      camera.up.copy(up);
      camera.quaternion
        .setFromAxisAngle(up, turn.x + wander.tilt * Math.cos(a) + wander.look)
        .multiply(facing)
        .multiply(q.setFromAxisAngle(side.set(1, 0, 0), -turn.y))
        .multiply(q.setFromAxisAngle(side.set(0, 0, 1), wander.tilt * 2 * Math.cos(a)));
    },
  };
}

/** Skims the ground of a rock that is nearly two kilometres across. */
async function makeSkim({ ctx }: Kit): Promise<Shown> {
  const { size, away, sun, speed, over, fov, ship, smooth, points, boulders } = TUNING.skim;
  const shape = groundShape();
  const toSun = new Vector3(0.55, 0.32, 0.77).normalize();
  const [across, along] = [new Vector3(), new Vector3()];
  across.set(0, 1, 0).cross(toSun).normalize();
  along.crossVectors(toSun, across);
  /** The way up at a place: an angle along the ring, and one toward the sun. */
  const upAt = (a: number, toward: number, out = new Vector3()) =>
    out
      .set(0, 0, 0)
      .addScaledVector(across, Math.cos(a) * Math.cos(toward))
      .addScaledVector(along, Math.sin(a) * Math.cos(toward))
      .addScaledVector(toSun, Math.sin(toward));
  const stretch = new Vector3(...shape.stretch);
  /** The ground under a way up, for a rock of size 1. The rock is stretched, so the way is bent back first. */
  const groundAt = (up: Vector3) => {
    const way = up.clone().divide(stretch).normalize();
    const own = [way.x, way.y, way.z] as const;
    return way.multiplyScalar(heightAt(shape, own)).multiply(stretch);
  };
  const turns = 2 * Math.PI;
  const step = turns / points;
  const reach = Math.ceil(smooth / (size * Math.cos(sun) * step));
  const round = (i: number) => ((i % points) + points) % points;
  const near = (list: number[], i: number) =>
    Array.from({ length: 2 * reach + 1 }, (_, k) => list[round(i + k - reach)]!);
  const ground = Array.from({ length: points }, (_, i) => groundAt(upAt(i * step, sun)).length());
  const highest = ground.map((_, i) => Math.max(...near(ground, i)));
  const mean = (list: number[]) =>
    list.map((_, i) => near(list, i).reduce((a, b) => a + b, 0) / (2 * reach + 1));
  const height = mean(mean(highest)).map((h) => h * size + over);
  const heightOf = (a: number) => {
    const t = a / step;
    const i = Math.floor(t);
    const k = t - i;
    // Through four points, so that the way has no corners.
    const [p, q, r, s] = [-1, 0, 1, 2].map((d) => height[round(i + d)]!) as [
      number,
      number,
      number,
      number,
    ];
    return q + 0.5 * k * (r - p + k * (2 * p - 5 * q + 4 * r - s + k * (3 * (q - r) + s - p)));
  };
  const rng = makeRng(derive(0, 'boulders'));
  const at = Array.from({ length: boulders.many }, () => {
    const up = upAt(rng.range(0, turns), sun + rng.normal() * 0.5 * boulders.band);
    const p = groundAt(up);
    return [p.x, p.y, p.z] as const;
  });
  await rest();
  const middle = toSun.clone().multiplyScalar(-away);
  const light = lightFor(new Quaternion());
  light.toSun.copy(toSun);
  light.toBack.copy(toSun).multiplyScalar(-1).addScaledVector(along, 0.6);
  light.back.multiplyScalar(0.45);
  const rocks = await createRocks(ctx, {
    field: {
      ...{ seed: 5, level: middle.y, kinds: SKY_KINDS },
      placed: [{ at: [middle.x, middle.y, middle.z], size, shape: GROUND, isStill: true }],
      strewn: { at, size: boulders.size, shapes: rubble, sunk: boulders.sunk },
    },
    ...{ light, colors: COLORS, rest, hasGround: true },
  });
  const [up, next, nose, side] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const [frame, q] = [new Matrix4(), new Quaternion()];
  const pace = speed / (size * Math.cos(sun));
  return {
    ...shown(ctx, rocks, light.toSun, new Vector3(...ship)),
    fov,
    move(time, turn, camera) {
      const a = pace * time;
      upAt(a, sun, up);
      camera.position.copy(up).multiplyScalar(heightOf(a)).add(middle);
      upAt(a + 0.02, sun, next)
        .multiplyScalar(heightOf(a + 0.02))
        .add(middle);
      nose.copy(next).sub(camera.position).normalize();
      camera.up.copy(up);
      side.set(0, 0, 0);
      camera.quaternion
        .setFromRotationMatrix(frame.lookAt(side, nose, up))
        .multiply(q.setFromAxisAngle(side.set(0, 1, 0), turn.x))
        .multiply(q.setFromAxisAngle(side.set(1, 0, 0), -turn.y - 0.2));
    },
  };
}

export default [
  { id: 'rocks', name: 'Asteroids', order: 0, make: makeRocks },
  { id: 'skim', name: 'Skim a giant rock', order: 0.6, make: makeSkim },
  { id: 'belt', name: 'Fly the asteroids', order: 0.5, make: makeBelt },
] satisfies PlaceDef[];
