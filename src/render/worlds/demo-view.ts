import { Color, PerspectiveCamera, Quaternion, Scene, Vector3, type WebGLRenderer } from 'three';
import type { FrameInfo, QualitySettings } from '@/contracts';
import { momentum } from '@/sim';
import { createRenderer } from '../core/renderer';
import { toFront } from '../core/sharp';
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
import { attitudeOf, createFlightPose } from '../momentum/pose';
import { TumblingShip } from '../momentum/ship';
import { legFor, StandIn } from '../momentum/stand-in';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { halfAngle, type Reach } from './distance';
import { type FlybyPoint, makeFlyby } from './flyby';
import { floorShare, GravityUp } from './gravity-up';
import { HeavyHole, shadowAngle } from './hole';
import { WORLD_LOOKS, type WorldLookId } from './looks';
import { World } from './world';

/** A flight past a planet that flies itself, for judging size. It is not the game's flight and has no controls. */

const TUNING = {
  /** Seconds before and after the lowest point. */
  from: -20,
  to: 15,
  seed: 11,
  pass: { height: 190, speed: 270, bend: 1.35, lean: 0.5 },
  /** True below the height where the planet still pulls with 12 cu/s². */
  reach: { exact: 2650, double: 750, power: 2 },
  /**
   * A black hole in the planet's place. Its horizon is so much of the planet's radius, which makes the dark disc a little
   * larger than the planet. The pass is this many horizons high, and the ship looks down on the gas at this angle, rad.
   */
  hole: {
    horizon: 0.45,
    height: 3.2,
    speed: 330,
    over: 0.85,
    exact: 3.5,
    light: 4,
    nod: { over: 0.4, ahead: 0.7 },
  },
  holeLight: new Color(1, 0.62, 0.32),
  /** Where the sun is: this much over the lowest point, back along the way in, and to the side. */
  sun: { over: 0.85, back: 0.5, side: 0.4 },
  sunColor: new Color(1.95, 1.78, 1.56),
  moon: { radius: 210, exact: 700, at: 4.6, height: 130, side: -0.85, seed: 5 },
  /** The game's own camera at its default values: degrees across, then cu behind and above, then degrees down. */
  camera: { fov: 110, back: 13.3, up: 4.9, down: 4, near: 0.5, far: 60_000 },
  /** The ship turns its nose toward the planet by this much when that fills the sky, rad. */
  nod: 0.2,
  /** Steps in which the up of the view is worked out, s. */
  step: 1 / 60,
  /** Looking back: when the view starts to turn by itself, and for how long it turns, s. The planet then stands beside the ship by so much, rad. */
  back: { at: 2.6, seconds: 1.8, beside: 0.34 },
  bloom: 0.75,
  dust: 420,
  shipLength: 5.8,
};

export const DEMO = { from: TUNING.from, to: TUNING.to };

export interface DemoSettings {
  look: WorldLookId | 'hole';
  /** Radius of the planet, cu. */
  radius: number;
  /** The way to a far planet is stretched. */
  isStretched: boolean;
  /** Down turns to the planet. */
  hasDown: boolean;
  view: 'auto' | 'ahead' | 'back';
}
export const DEMO_SETTINGS: DemoSettings = {
  look: 'ocean',
  radius: 1500,
  isStretched: true,
  hasDown: true,
  view: 'auto',
};

export interface DemoNumbers {
  /** cu/s. */
  speed: number;
  /** Over the ground, cu. */
  height: number;
  /** Of the planet, degrees across. */
  across: number;
  /** Of the planet, ship lengths across. */
  ships: number;
}

export interface DemoView extends SceneSource {
  set(settings: DemoSettings): void;
  /** Any moment of the flight, in any order. */
  show(t: number, frame: FrameInfo): DemoNumbers;
  /** The sky is finished. Until then a hole shows no light from behind the camera. */
  readonly isReady: boolean;
  dispose(): void;
}

const smooth = (from: number, to: number, x: number) => {
  const f = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return f * f * (3 - 2 * f);
};

export function createDemoView({ ctx, post, aspect }: ViewHost): DemoView {
  const scene = new Scene();
  const { camera: cam, step, pass } = TUNING;
  const upright = (360 / Math.PI) * Math.atan((Math.tan((cam.fov * Math.PI) / 360) * 9) / 16);
  const camera = new PerspectiveCamera(upright, aspect, cam.near, cam.far);
  installRelativityLUTs(ctx.shared);
  const leg = { ...momentum.makeLeg(TUNING.seed, 0), rocks: [], gates: [], wisps: [], orbs: [] };
  const state = momentum.createFlight(leg, 0);
  const spec = legFor(leg);
  const standIn = new StandIn(spec);
  const layers = cruiseLayerMakers(spec, ctx, camera).map((make) => make());
  const motes = new CruiseMotes(ctx, TUNING.seed);
  const ship = new TumblingShip(ctx, state.hull);
  for (const layer of layers) scene.add(layer.object);
  scene.add(toFront(motes.object), ship.object);
  post.bloom = TUNING.bloom;

  const pose = createFlightPose();
  const old = createPose();
  const point: FlybyPoint = { position: new Vector3(), velocity: new Vector3() };
  const sun = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const sight = new Vector3();
  const still = new Vector3();
  const swing = new Quaternion();
  let settings: DemoSettings | null = null;
  let path = makeFlyby({ radius: DEMO_SETTINGS.radius, ...pass });
  let worlds: World[] = [];
  let hole: HeavyHole | null = null;
  /** The up of the view for each step of the flight. It is worked out before, so that any moment can be shown. */
  let ups: Vector3[] = [];

  const radiusOf = (s: DemoSettings) =>
    s.look === 'hole' ? s.radius * TUNING.hole.horizon : s.radius;
  const passOf = (s: DemoSettings) => {
    const { height, speed } = TUNING.hole;
    const radius = radiusOf(s);
    return s.look === 'hole'
      ? { ...pass, radius, height: height * radius, speed }
      : { ...pass, radius };
  };
  const reachOf = (s: DemoSettings): Reach => ({
    ...TUNING.reach,
    ...(s.look === 'hole' && { exact: TUNING.hole.exact * radiusOf(s) }),
    ...(!s.isStretched && { power: 0 }),
  });
  const widthOf = (s: DemoSettings, at: Vector3) =>
    2 * (s.look === 'hole' ? shadowAngle : halfAngle)(at.length(), radiusOf(s), reachOf(s));

  /** Along the way, a little toward the planet when it is near. */
  function noseAt(s: DemoSettings, { position, velocity }: FlybyPoint, out: Vector3): Vector3 {
    out.copy(velocity).normalize();
    right.copy(position).addScaledVector(out, -position.dot(out)).normalize();
    let nod = TUNING.nod * floorShare(widthOf(s, position));
    if (s.look === 'hole') {
      // The nose leans toward the hole on the way in, and away from it on the way out, so that a look back finds it.
      const { over, ahead } = TUNING.hole.nod;
      const cos = -position.dot(out) / position.length();
      const sin = Math.sqrt(1 - cos * cos);
      nod = sin * (over * sin + ahead * cos);
      right.copy(position).addScaledVector(out, -position.dot(out)).normalize();
    }
    return out.addScaledVector(right, -Math.tan(nod)).normalize();
  }

  function planUps(s: DemoSettings): void {
    ups = [];
    const nose = new Vector3();
    const last = new Vector3();
    const away = new Vector3();
    const turn = new Quaternion();
    const carried = new GravityUp();
    for (let t = TUNING.from; t <= TUNING.to + step; t += step) {
      path.at(t, point);
      noseAt(s, point, nose);
      // The view bends with the way and takes its up along, so it never twists by itself.
      if (ups.length > 0) carried.up.applyQuaternion(turn.setFromUnitVectors(last, nose));
      last.copy(nose);
      away.copy(point.position).normalize();
      carried.update(nose, away, s.hasDown ? widthOf(s, point.position) : 0, step);
      ups.push(carried.up.clone());
    }
  }

  function upAt(t: number, out: Vector3): Vector3 {
    const x = Math.min(ups.length - 1.001, Math.max(0, (t - TUNING.from) / step));
    const i = Math.floor(x);
    return out.lerpVectors(ups[i]!, ups[i + 1]!, x - i).normalize();
  }

  return {
    scene,
    camera,
    set(next) {
      const before = settings;
      settings = { ...next };
      path = makeFlyby(passOf(next));
      path.at(0, point);
      sun.copy(point.position).normalize().multiplyScalar(TUNING.sun.over);
      right.crossVectors(point.velocity, point.position).normalize();
      sun.addScaledVector(right, TUNING.sun.side);
      path.at(TUNING.from, point);
      sun.addScaledVector(right.copy(point.velocity).normalize(), -TUNING.sun.back).normalize();
      planUps(next);
      const same =
        before?.look === next.look &&
        before.radius === next.radius &&
        before.isStretched === next.isStretched;
      if (same) return;
      // The old ones go last, so that shaders both use are kept.
      const gone = worlds;
      const reach = reachOf(next);
      hole?.dispose();
      hole = null;
      if (next.look === 'hole') {
        // The gas lies so that the ship crosses its plane outside it, a quarter turn before and after the lowest point.
        path.at(0, point);
        const over = point.position.normalize();
        const beside = new Vector3().crossVectors(point.velocity.normalize(), over);
        const { over: angle } = TUNING.hole;
        hole = new HeavyHole(ctx, {
          ...{ position: new Vector3(), radius: radiusOf(next), seed: TUNING.seed, reach },
          axis: beside.multiplyScalar(Math.cos(angle)).addScaledVector(over, Math.sin(angle)),
        });
        scene.add(hole.object);
        for (const w of gone) w.dispose();
        worlds = [];
        return;
      }
      const planet = new World(ctx, {
        position: new Vector3(),
        radius: next.radius,
        look: WORLD_LOOKS[next.look],
        seed: TUNING.seed,
        reach,
      });
      // A moon beside the way out: something small to measure the planet by.
      const { moon } = TUNING;
      path.at(moon.at, point);
      right.crossVectors(point.velocity, point.position).normalize();
      const over = up.copy(point.position).normalize();
      const position = point.position
        .clone()
        .addScaledVector(right, (moon.radius + moon.height) * moon.side)
        .addScaledVector(over, (moon.radius + moon.height) * Math.sqrt(1 - moon.side ** 2));
      worlds = [
        planet,
        new World(ctx, {
          ...{ position, radius: moon.radius, look: WORLD_LOOKS.moon, seed: moon.seed },
          reach: { ...reach, exact: moon.exact },
        }),
      ];
      for (const w of worlds) scene.add(w.object);
      for (const w of gone) w.dispose();
    },

    show(t, frame) {
      const s = settings ?? DEMO_SETTINGS;
      path.at(t, point);
      const { position, velocity } = point;
      const speed = velocity.length();
      upAt(t, up);
      pose.position.copy(position);
      pose.velocity.copy(velocity);
      pose.course.copy(velocity).normalize();
      noseAt(s, point, pose.nose);
      pose.up.copy(up);
      attitudeOf(pose.nose, pose.up, pose.attitude);

      sight.copy(pose.nose);
      right.crossVectors(sight, up).normalize();
      up.crossVectors(right, sight);
      const auto = smooth(0, 1, (t - TUNING.back.at) / TUNING.back.seconds);
      const turned = s.view === 'auto' ? auto : s.view === 'back' ? 1 : 0;
      swing.setFromAxisAngle(up, turned * (Math.PI - TUNING.back.beside));
      sight.applyQuaternion(swing);
      right.applyQuaternion(swing);
      camera.position.copy(position).addScaledVector(up, cam.up).addScaledVector(sight, -cam.back);
      camera.up.copy(up);
      const tilt = (cam.down * Math.PI) / 180;
      camera.lookAt(right.copy(camera.position).add(sight).addScaledVector(up, -Math.tan(tilt)));
      camera.updateMatrixWorld();

      setRelativity(ctx.shared, still, camera.position, false);
      const stand = standIn.follow(leg, pose, state);
      old.position.copy(position);
      old.heading.copy(pose.course);
      motes.update(old, TUNING.dust * (speed / pass.speed) * 0.5, camera);
      for (const layer of layers) layer.update(stand, stand, frame, []);
      hole?.update(camera, frame.time, frame.dt);
      const glow = hole && {
        ...{ position: hole.object.position, color: TUNING.holeLight, radius: hole.spec.radius },
        intensity: TUNING.hole.light * floorShare(widthOf(s, position)),
      };
      ship.update(state, pose, camera, frame.time, frame.dt, glow ?? undefined);
      const light = { camera, time: frame.time, sun, sunColor: TUNING.sunColor };
      for (const w of worlds) w.update(light);
      return {
        speed,
        height: position.length() - radiusOf(s),
        across: (180 / Math.PI) * widthOf(s, position),
        ships: (2 * radiusOf(s)) / TUNING.shipLength,
      };
    },
    get isReady() {
      return layers.some((layer) => layer.restSky);
    },
    prepare(frame) {
      for (const layer of layers) layer.prepare?.(frame);
      hole?.prepare(layers, camera);
    },
    resize(next) {
      camera.aspect = next;
      camera.updateProjectionMatrix();
    },
    contextRestored() {
      for (const layer of layers) layer.contextRestored?.();
    },
    dispose() {
      for (const layer of layers) layer.dispose();
      for (const w of worlds) w.dispose();
      hole?.dispose();
      motes.dispose();
      ship.dispose();
    },
  };
}

export async function openDemo(
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
) {
  registerCruiseView((host) => createDemoView(host) as unknown as CruiseSceneView);
  const game = createRenderer(renderer ? { renderer, dynamicResolution: false } : {});
  await game.init(canvas, quality);
  game.setMode('cruise');
  return { game, view: game.cruise as unknown as DemoView };
}
