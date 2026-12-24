import { PerspectiveCamera, Scene, Vector3, type WebGLRenderer } from 'three';
import type { FrameInfo, QualitySettings } from '@/contracts';
import { light, momentum } from '@/sim';
import { createRenderer } from '../core/renderer';
import {
  type CruiseSceneView,
  registerCruiseView,
  type SceneSource,
  type ViewHost,
} from '../core/views';
// Brings in the sky and nebula layers.
import '../cruise';
import { cruiseLayerMakers } from '../cruise/layers';
import { CruiseMotes } from '../cruise/motes';
import { createPose } from '../cruise/pose';
import { FlightCamera } from '../momentum/camera';
import { attitudeOf, createFlightPose } from '../momentum/pose';
import { TumblingShip } from '../momentum/ship';
import { legFor, StandIn } from '../momentum/stand-in';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { YardBodies } from './bodies';
import { Hoops } from './hoops';
import { type Mark, markOf } from './marks';

export type { Mark } from './marks';

const TUNING = {
  near: 0.5,
  far: 60_000,
  /** The sky's own, so that the yard lies in the same place each time. */
  sky: 11,
  /** The dust shows cu flown for each second aboard, but no streak is longer than at this speed, cu/s. */
  dust: 240,
  /**
   * How much of the true change in brightness is shown, 1 for all of it. At level 3 the planet ahead would be some
   * hundred times too bright to see its bands, and the one behind as much too dark. Its colour changes in full.
   */
  beam: { bodies: 0.12, sky: 0.6 },
  /** The canopy darkens for the sky as it crowds together ahead: its light at level `at`, against the light at rest. */
  canopy: { least: 0.2, at: 2.5 },
  /**
   * The free camera, a little farther back and higher than in the other flights: near light speed all there is to see
   * lies round the way of the ship, and the ship should not cover it.
   */
  camera: { distance: 400, height: 190, angle: -4 },
  /** The picture draws in with the level, from the first width to the last at level `at`: degrees from side to side. */
  zoom: { wide: 110, close: 84, at: 3 },
  bloom: { rest: 0.9, fast: 0.55, level: 3 },
  /** A marker for the nose stands this far out, cu. */
  nose: 400,
};

/** A moment of a flight. Axes of the sim: x right, y up, z forward. */
export interface YardMoment {
  x: number;
  y: number;
  z: number;
  /** Shares of light speed times the stretch factor. */
  ux: number;
  uy: number;
  uz: number;
  nose: readonly [number, number, number];
  up: readonly [number, number, number];
  thrust: number;
  reverse: number;
  /** The gate to fly through now. */
  next: number;
}

export interface YardMarks {
  gate: Mark;
  /** Where the ship is going. */
  way: Mark;
  nose: Mark;
  /** One for each body of the yard. */
  bodies: Mark[];
}

export interface YardView extends SceneSource {
  load(yard: light.Yard): void;
  update(now: Readonly<YardMoment>, frame: FrameInfo): void;
  /** Where things are in the last picture, for signs over it. */
  marks(): YardMarks;
  /** The next `update` shows another flight. */
  jump(): void;
  /** The camera stick, each -1 to 1, right and pulled back positive. */
  look(x: number, y: number): void;
  /** Whether the picture draws in as the level rises. At the start it does. */
  setZoom(on: boolean): void;
  dispose(): void;
}

/**
 * A yard as a ship near light speed sees it. Everything in it is at rest, so the light that arrives is the light that
 * someone standing still would get at the same place. Only where it comes from, its colour and its strength change with
 * the ship's speed, and those the relativity chunk works out for each corner of each thing.
 */
export function createYardView({ ctx, post, aspect }: ViewHost): YardView {
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, aspect, TUNING.near, TUNING.far);
  const chase = new FlightCamera(camera);
  chase.mode = 'free';
  // With all that lies ahead in a narrow cone, a view that turns with the nose would lose it at every bend.
  chase.freeLooks = 'travel';
  Object.assign(chase.values, TUNING.camera);
  if (!ctx.shared.uBlackbodyLUT.value) installRelativityLUTs(ctx.shared);
  // The same light speed for all, and a share of the brightness of its own for each.
  const withBeam = (beam: number) => ({
    ...ctx,
    shared: { ...ctx.shared, uRelBeam: { value: beam }, uRelEye: { value: 1 } },
  });
  const near = withBeam(TUNING.beam.bodies);
  const sky = withBeam(TUNING.beam.sky);
  const leg = { ...momentum.makeLeg(TUNING.sky, 0), rocks: [], gates: [], wisps: [], orbs: [] };
  const state = momentum.createFlight(leg, 0);
  const spec = legFor(leg);
  const standIn = new StandIn(spec);
  const layers = cruiseLayerMakers(spec, sky, camera).map((make) => make());
  const motes = new CruiseMotes(near, TUNING.sky);
  const ship = new TumblingShip(ctx, state.hull);
  for (const layer of layers) scene.add(layer.object);
  scene.add(motes.object, ship.object);

  const pose = createFlightPose();
  const old = createPose();
  const beta = new Vector3();
  const place = new Vector3();
  const still = new Vector3();
  let yard: light.Yard | null = null;
  let bodies: YardBodies | null = null;
  let hoops: Hoops | null = null;
  let next = 0;
  let hasZoom = true;

  function clear(): void {
    bodies?.dispose();
    hoops?.dispose();
  }

  return {
    scene,
    camera,
    load(asked) {
      clear();
      yard = asked;
      bodies = new YardBodies(near, asked.bodies, asked.sun);
      hoops = new Hoops(ctx, asked.gates);
      scene.add(bodies.object, hoops.object);
      this.jump();
    },
    update(now, frame) {
      const { time, dt } = frame;
      const proper = Math.hypot(now.ux, now.uy, now.uz);
      const stretch = Math.hypot(1, proper);
      const { light: c } = light.LIGHT_TUNING;
      next = now.next;
      beta.set(now.ux, now.uy, -now.uz).divideScalar(stretch);
      pose.position.set(now.x, now.y, -now.z);
      pose.velocity.copy(beta).multiplyScalar(c);
      if (proper > 0) pose.course.copy(beta).normalize();
      pose.nose.set(now.nose[0], now.nose[1], -now.nose[2]);
      pose.up.set(now.up[0], now.up[1], -now.up[2]);
      attitudeOf(pose.nose, pose.up, pose.attitude);
      const level = Math.asinh(proper) / Math.LN2;
      const { wide, close, at: full } = TUNING.zoom;
      chase.values.fov = hasZoom ? wide + (close - wide) * Math.min(1, level / full) : wide;
      chase.update(pose, still, dt, time, ctx.quality.shake);

      setRelativity(ctx.shared, beta, camera.position, false);
      const { rest, fast, level: at } = TUNING.bloom;
      post.bloom = rest + (fast - rest) * Math.min(1, level / at);
      post.autoExposure = 1;

      const { least, at: dark } = TUNING.canopy;
      sky.shared.uRelEye.value = 1 - (1 - least) * Math.min(1, level / dark);
      const stand = standIn.follow(leg, pose, state);
      for (const layer of layers) layer.update(stand, stand, frame, []);
      old.position.copy(pose.position);
      old.heading.copy(pose.course);
      motes.update(old, Math.min(TUNING.dust, c * proper), camera);
      bodies?.update({ time, dt, camera });
      hoops?.update(next);
      state.thrusting = now.thrust > 0;
      ship.update(state, pose, camera, time, dt);
    },
    marks() {
      const at = (x: number, y: number, z: number, radius = 0) =>
        markOf(place.set(x, y, -z), radius, beta, camera);
      const gate = yard!.gates[Math.min(next, yard!.gates.length - 1)]!;
      const seen = (way: Vector3) =>
        markOf(place.copy(pose.position).addScaledVector(way, TUNING.nose), 0, still, camera);
      return {
        gate: at(gate.x, gate.y, gate.z, gate.radius),
        way: seen(pose.course),
        // The nose is the crew's own, so light speed does not move it.
        nose: seen(pose.nose),
        bodies: yard!.bodies.map((b) => at(b.x, b.y, b.z, b.radius)),
      };
    },
    jump() {
      chase.reset();
      ship.settle();
    },
    look: (x, y) => chase.setLook(x, y),
    setZoom(on) {
      hasZoom = on;
    },
    prepare(frame) {
      for (const layer of layers) layer.prepare?.(frame);
    },
    resize(to) {
      camera.aspect = to;
      camera.updateProjectionMatrix();
    },
    contextRestored() {
      for (const layer of layers) layer.contextRestored?.();
    },
    dispose() {
      clear();
      for (const layer of layers) layer.dispose();
      motes.dispose();
      ship.dispose();
    },
  };
}

/** The game's renderer with a yard in place of the flight. Call `game.render(frame)`. */
export async function openYard(
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
) {
  registerCruiseView((host) => createYardView(host) as unknown as CruiseSceneView);
  const game = createRenderer(renderer ? { renderer, dynamicResolution: false } : {});
  await game.init(canvas, quality);
  game.setMode('cruise');
  return { game, view: game.cruise as unknown as YardView };
}
