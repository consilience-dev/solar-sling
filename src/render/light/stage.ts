import { PerspectiveCamera, Scene, Vector3 } from 'three';
import type { FrameInfo, LegSpec } from '@/contracts';
import { light, momentum } from '@/sim';
import { toFront } from '../core/sharp';
import type { RenderContext } from '../core/types';
import type { ViewHost } from '../core/views';
// Brings in the sky and nebula layers.
import '../cruise';
import type { CruiseLayer } from '../cruise/layers';
import { CruiseMotes } from '../cruise/motes';
import { createPose } from '../cruise/pose';
import { FlightCamera } from '../momentum/camera';
import { attitudeOf, createFlightPose } from '../momentum/pose';
import { TumblingShip } from '../momentum/ship';
import { legFor, StandIn } from '../momentum/stand-in';
import { installRelativityLUTs, setRelativity } from '../relativity/uniforms';
import { type Mark, markOf } from './marks';

const TUNING = {
  near: 0.5,
  far: 60_000,
  /** The sky's own, so that a map lies in the same place each time. */
  sky: 11,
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

/** A ship at a moment of a flight. Axes of the sim: x right, y up, z forward. */
export interface ShipMoment {
  x: number;
  y: number;
  z: number;
  /** Shares of light speed times the stretch factor, past someone who is at rest beside the ship. */
  ux: number;
  uy: number;
  uz: number;
  nose: readonly [number, number, number];
  up: readonly [number, number, number];
  thrust: number;
  reverse: number;
}

export interface StageMarks {
  /** Where the ship is going. */
  way: Mark;
  nose: Mark;
}

export interface StageLook {
  /** How much of the true change in brightness near things show, 1 for all of it. */
  beam: number;
  /** The dust shows cu flown for each second aboard, but no streak is longer than at this speed, cu/s. */
  dust: number;
  /** Draws the dust this early, so that what comes later covers it. */
  dustOrder?: number;
}

export type LayerMaker = (
  spec: LegSpec,
  ctx: RenderContext,
  camera: PerspectiveCamera,
) => CruiseLayer[];

/** The ship, its camera, the dust and the sky, as every flight near light speed has them. */
export class LightStage {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  /** The ship's velocity in world axes, light speed 1. */
  readonly beta = new Vector3();
  readonly layers: CruiseLayer[];
  /** What is near is drawn with this, and what is far with `sky`. */
  readonly near: RenderContext;
  private readonly chase: FlightCamera;
  private readonly leg = {
    ...momentum.makeLeg(TUNING.sky, 0),
    ...{ rocks: [], gates: [], wisps: [], orbs: [] },
  };
  private readonly state = momentum.createFlight(this.leg, 0);
  private readonly standIn: StandIn;
  private readonly motes: CruiseMotes;
  private readonly ship: TumblingShip;
  private readonly pose = createFlightPose();
  private readonly old = createPose();
  private readonly place = new Vector3();
  private readonly still = new Vector3();
  private hasZoom = true;

  constructor(
    private readonly host: ViewHost,
    private readonly style: StageLook,
    sky: RenderContext,
    makeLayers: LayerMaker,
  ) {
    const { ctx, aspect } = host;
    this.camera = new PerspectiveCamera(70, aspect, TUNING.near, TUNING.far);
    this.chase = new FlightCamera(this.camera);
    this.chase.mode = 'free';
    // With all that lies ahead in a narrow cone, a view that turns with the nose would lose it at every bend.
    this.chase.freeLooks = 'travel';
    Object.assign(this.chase.values, TUNING.camera);
    this.near = withBeam(ctx, style.beam);
    const spec = legFor(this.leg);
    this.standIn = new StandIn(spec);
    this.layers = makeLayers(spec, sky, this.camera);
    this.motes = new CruiseMotes(this.near, TUNING.sky);
    if (style.dustOrder !== undefined)
      this.motes.object.traverse((o) => {
        o.renderOrder = style.dustOrder!;
      });
    this.ship = new TumblingShip(ctx, this.state.hull);
    for (const layer of this.layers) this.scene.add(layer.object);
    this.scene.add(toFront(this.motes.object), this.ship.object);
  }

  /**
   * Puts the ship and the camera in place and tells the shaders of the ship's speed. `beforeSky` runs when both are
   * known. Gives the level.
   */
  update(now: Readonly<ShipMoment>, frame: FrameInfo, beforeSky?: (level: number) => void): number {
    const { time, dt } = frame;
    const { ctx, post } = this.host;
    const { pose, beta, chase, camera, state } = this;
    const proper = Math.hypot(now.ux, now.uy, now.uz);
    const { light: c } = light.LIGHT_TUNING;
    beta.set(now.ux, now.uy, -now.uz).divideScalar(Math.hypot(1, proper));
    pose.position.set(now.x, now.y, -now.z);
    pose.velocity.copy(beta).multiplyScalar(c);
    if (proper > 0) pose.course.copy(beta).normalize();
    pose.nose.set(now.nose[0], now.nose[1], -now.nose[2]);
    pose.up.set(now.up[0], now.up[1], -now.up[2]);
    attitudeOf(pose.nose, pose.up, pose.attitude);
    const level = Math.asinh(proper) / Math.LN2;
    const { wide, close, at: full } = TUNING.zoom;
    chase.values.fov = this.hasZoom ? wide + (close - wide) * Math.min(1, level / full) : wide;
    chase.update(pose, this.still, dt, time, ctx.quality.shake);

    setRelativity(ctx.shared, beta, camera.position, false);
    const { rest, fast, level: at } = TUNING.bloom;
    post.bloom = rest + (fast - rest) * Math.min(1, level / at);
    post.autoExposure = 1;

    beforeSky?.(level);
    const stand = this.standIn.follow(this.leg, pose, state);
    for (const layer of this.layers) layer.update(stand, stand, frame, []);
    this.old.position.copy(pose.position);
    this.old.heading.copy(pose.course);
    this.motes.update(this.old, Math.min(this.style.dust, c * proper), camera);
    state.thrusting = now.thrust > 0;
    this.ship.update(state, pose, camera, time, dt);
    return level;
  }

  /** Where a thing at rest is in the last picture. Axes of the sim. */
  mark(x: number, y: number, z: number, radius: number): Mark {
    return markOf(this.place.set(x, y, -z), radius, this.beta, this.camera);
  }

  marks(): StageMarks {
    const seen = (way: Vector3) => {
      this.place.copy(this.pose.position).addScaledVector(way, TUNING.nose);
      return markOf(this.place, 0, this.still, this.camera);
    };
    // The nose is the crew's own, so light speed does not move it.
    return { way: seen(this.pose.course), nose: seen(this.pose.nose) };
  }

  jump(): void {
    this.chase.reset();
    this.ship.settle();
  }

  look(x: number, y: number): void {
    this.chase.setLook(x, y);
  }

  setZoom(on: boolean): void {
    this.hasZoom = on;
  }

  prepare(frame: FrameInfo): void {
    for (const layer of this.layers) layer.prepare?.(frame);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  contextRestored(): void {
    for (const layer of this.layers) layer.contextRestored?.();
  }

  dispose(): void {
    for (const layer of this.layers) layer.dispose();
    this.motes.dispose();
    this.ship.dispose();
  }
}

/** The same light speed for all, and a share of the brightness of its own. */
export function withBeam(ctx: RenderContext, beam: number): RenderContext {
  if (!ctx.shared.uBlackbodyLUT.value) installRelativityLUTs(ctx.shared);
  return {
    ...ctx,
    shared: { ...ctx.shared, uRelBeam: { value: beam }, uRelEye: { value: 1 } },
  };
}

/** What `createRenderer` asks of a scene, and what every page of a flight near light speed does with it. */
export const sceneOf = (stage: LightStage) => ({
  scene: stage.scene,
  camera: stage.camera,
  jump: () => stage.jump(),
  /** The camera stick, each -1 to 1, right and pulled back positive. */
  look: (x: number, y: number) => stage.look(x, y),
  /** Whether the picture draws in as the level rises. At the start it does. */
  setZoom: (on: boolean) => stage.setZoom(on),
  prepare: (frame: FrameInfo) => stage.prepare(frame),
  resize: (aspect: number) => stage.resize(aspect),
  contextRestored: () => stage.contextRestored(),
});
