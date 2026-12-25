import { PerspectiveCamera, Scene, Vector3, type WebGLRenderer } from 'three';
import type { FrameInfo, QualitySettings } from '@/contracts';
import { type bodies, momentum } from '@/sim';
import { createRenderer } from '../core/renderer';
import { toFront } from '../core/sharp';
import type { RenderContext } from '../core/types';
import {
  type CruiseSceneView,
  registerCruiseView,
  type SceneSource,
  type ViewHost,
} from '../core/views';
// Brings in the sky and nebula layers.
import '../cruise';
import { type CruiseLayer, cruiseLayerMakers } from '../cruise/layers';
import { CruiseMotes } from '../cruise/motes';
import { createPose } from '../cruise/pose';
import { attitudeOf, createFlightPose } from '../momentum/pose';
import { TumblingShip } from '../momentum/ship';
import { legFor, StandIn } from '../momentum/stand-in';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { SystemView } from './system-view';

/** A sky, the ship and one system, for looking at bodies: the page of all bodies and the stills. It is not the game's flight. */

const TUNING = {
  seed: 11,
  /** The game's own camera: degrees across, then cu behind and above, then degrees down. */
  camera: { fov: 110, back: 13.3, up: 4.9, down: 4, near: 0.5, far: 200_000 },
  bloom: 0.75,
  dust: 420,
  usual: 270,
};

export interface Spot {
  position: Vector3;
  /** Unit vector the ship flies along and points at. */
  nose: Vector3;
  up: Vector3;
  /** cu/s. */
  speed: number;
}

export interface Stage extends SceneSource {
  readonly ctx: RenderContext;
  /** The painted sky. */
  readonly layers: readonly CruiseLayer[];
  /** Fetches what a system needs, and then shows it in place of the last one. */
  setSystem(system: bodies.BodySystem): Promise<void>;
  readonly system: SystemView | null;
  /** With no ship the camera stands at the spot itself. */
  show(spot: Spot, frame: FrameInfo, hasShip?: boolean): void;
  /** The sky is finished. Until then a black hole shows no light from behind the camera. */
  readonly isReady: boolean;
  dispose(): void;
}

export function createStage({ ctx, post, aspect }: ViewHost): Stage {
  const scene = new Scene();
  const { camera: cam } = TUNING;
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
  const right = new Vector3();
  const up = new Vector3();
  const still = new Vector3();
  let view: SystemView | null = null;
  let wanted = 0;

  return {
    ctx,
    layers,
    scene,
    camera,
    get system() {
      return view;
    },
    async setSystem(system) {
      const mine = ++wanted;
      const next = await SystemView.load(ctx, system);
      // Somebody has picked another one in the meantime.
      if (mine !== wanted) return next.dispose();
      // The old one goes last, so that shaders both use are kept.
      const gone = view;
      view = next;
      scene.add(next.object);
      gone?.dispose();
    },
    show({ position, nose, up: over, speed }, frame, hasShip = true) {
      pose.position.copy(position);
      pose.velocity.copy(nose).multiplyScalar(speed);
      pose.course.copy(nose);
      pose.nose.copy(nose);
      right.crossVectors(nose, over).normalize();
      up.crossVectors(right, nose);
      pose.up.copy(up);
      attitudeOf(pose.nose, pose.up, pose.attitude);
      camera.position.copy(position);
      camera.up.copy(up);
      const tilt = hasShip ? (cam.down * Math.PI) / 180 : 0;
      if (hasShip) camera.position.addScaledVector(up, cam.up).addScaledVector(nose, -cam.back);
      camera.lookAt(right.copy(camera.position).add(nose).addScaledVector(up, -Math.tan(tilt)));
      camera.updateMatrixWorld();
      setRelativity(ctx.shared, still, camera.position, false);
      const stand = standIn.follow(leg, pose, state);
      old.position.copy(position);
      old.heading.copy(pose.course);
      motes.update(old, TUNING.dust * (speed / TUNING.usual) * 0.5, camera);
      motes.object.visible = hasShip;
      ship.object.visible = hasShip;
      for (const layer of layers) layer.update(stand, stand, frame, []);
      view?.update({ camera, time: frame.time, dt: frame.dt });
      const light = view?.lightsOn(position)[0];
      ship.update(state, pose, camera, frame.time, frame.dt, light);
    },
    get isReady() {
      return layers.some((layer) => layer.restSky);
    },
    prepare(frame) {
      for (const layer of layers) layer.prepare?.(frame);
      view?.prepare(layers, camera);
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
      view?.dispose();
      motes.dispose();
      ship.dispose();
    },
  };
}

export async function openStage(
  canvas: HTMLCanvasElement,
  quality: QualitySettings,
  renderer?: WebGLRenderer,
) {
  registerCruiseView((host) => createStage(host) as unknown as CruiseSceneView);
  const game = createRenderer(renderer ? { renderer, dynamicResolution: false } : {});
  await game.init(canvas, quality);
  game.setMode('cruise');
  return { game, stage: game.cruise as unknown as Stage };
}
