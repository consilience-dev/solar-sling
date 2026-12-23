import {
  Color,
  type Object3D,
  type OrthographicCamera,
  PerspectiveCamera,
  Quaternion,
  Scene,
  type Texture,
  Vector3,
} from 'three';
import type { FrameInfo, SystemSpec } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { transit as transitLogic } from '@/sim';
import type { LightInfo } from '../core/types';
import { SHIP_LIGHT } from '../cruise/rig';
import type { StageViewer } from '../transit';
import swallowFrag from './glsl/swallow.frag.glsl?raw';
import {
  aim,
  aimInFlight,
  type CameraPose,
  clamp01,
  createCameraPose,
  ease,
  flightToMap,
  mix,
  poseOfFlight,
  poseOfMap,
  UNITS_PER_SU,
} from './path';
import { IN_FRONT, ScreenQuad } from './screen';
import { type Stagecraft, shipScale, type Take, type ViewName } from './stagecraft';
import { Wreck } from './wreck';

/** Heights are the picture height at the subject in ship radii or, for places, in their own radii. */
const TUNING = {
  dock: {
    lens: 0.58,
    pitch: 1.4,
    height: 7.5,
    /** Seconds to leave the map view, for the ship to reach the mat, and of the orbit slowing down. */
    leave: 3.2,
    slide: 2.6,
    orbit: 3.6,
    halfOrbit: Math.PI / 2,
    sway: 0.16,
    swayRate: 0.13,
    /** Height of the resting saucer's middle above a landing mat, in ship radii. */
    hover: 0.3,
    /** Without a mat: where the ship ends, in station radii from its centre and above its plane. */
    mat: 1.75,
    matLift: 0.12,
    /** The station sits this far below the middle, in picture heights, to leave the sky for the hole and the text. */
    low: 0.19,
  },
  swallowed: { seconds: 3.4, height: 0.4, pitch: 0.95, lens: 0.5 },
  destroyed: { lens: 0.42, pitch: 1.12, near: 6, far: 19, reach: 1.7, leave: 0.45, turn: 0.1 },
  starved: {
    lens: 0.42,
    pitch: 1.2,
    near: 9,
    far: 150,
    seconds: 14,
    leave: 1.6,
    turn: 0.05,
    dark: 0.3,
    drift: 3,
  },
  title: { lens: 0.5, pitch: 1.18, height: 170, turnRate: 0.035, low: 0.06, pan: 700 },
  /** The painting slides by this much, in map units, as the view tilts up. */
  paintingPan: 900,
  /** Reduced motion: moves happen before the picture is shown, and orbits stop. */
  calmDrift: 0.12,
} as const;

export type CinematicKind = 'dock' | 'swallowed' | 'destroyed' | 'starved' | 'title';
export interface CinematicContext {
  /** Title only: the system to show. A pretty sample by default. */
  spec?: SystemSpec;
  /** Reduced motion. */
  calm?: boolean;
  /** Called once when the picture has gone black (`swallowed`), or the ship rests on the mat (`dock`). */
  onSettled?: () => void;
}

const { fxSunlike, transitSim } = transitLogic;
const FLAT = new Quaternion();
const UP = new Vector3(0, 0, 1);
const QUARTER = new Quaternion(Math.SQRT1_2, 0, 0, Math.SQRT1_2);

/** A camera that takes over after an outcome, or behind the title. Runs until it is ended. */
export class Cinematic implements Take {
  readonly holds: readonly ViewName[] = ['transit', 'cruise'];
  /** Seconds since it started. */
  time = 0;

  private begun = false;
  private settled = false;
  private inFlight = false;
  private readonly camera = new PerspectiveCamera();
  private readonly probe = new PerspectiveCamera();
  private readonly start = createCameraPose();
  private readonly goal = createCameraPose();
  private readonly pose = createCameraPose();
  /** The ship when the cinematic began, map axes. The flight's ship sits at the origin of its own small map. */
  private readonly ship = new Vector3();
  private readonly heading = new Vector3(0, 1, 0);
  private readonly subject = new Vector3();
  private readonly place = new Vector3();
  private readonly key = new Vector3();
  /** The docked station, and how it stands on the map's plane with its front to the camera. */
  private station: Object3D | null = null;
  private readonly upright = new Quaternion();
  private readonly seat = new Vector3();
  private scale = 1;
  private beta = 0;
  private wreck: Wreck | null = null;
  private hole: { scene: Scene; quad: ScreenQuad<ReturnType<typeof swallowUniforms>> } | null =
    null;
  private readonly light: LightInfo = {
    position: new Vector3(),
    color: new Color().copy(SHIP_LIGHT.color),
    intensity: 1,
    radius: 5,
  };
  private readonly viewer: StageViewer;

  constructor(
    private readonly craft: Stagecraft,
    readonly kind: CinematicKind,
    private readonly context: CinematicContext = {},
  ) {
    this.viewer = {
      camera: this.camera,
      modeBlend: 0,
      shade: 0,
      backdrop: { x: 0, y: 0, viewHeight: 1 },
      ship: {
        visible: kind !== 'destroyed' && kind !== 'title',
        position: new Vector3(),
        heading: new Vector3(0, 1, 0),
        scale: 1,
        level: 0,
        beta: 0,
        light: this.light,
        lightShare: 0,
      },
    };
    if (kind === 'title') void this.loadTitle();
  }

  end(): void {
    this.station?.quaternion.identity();
    this.wreck?.dispose();
    this.hole?.quad.dispose();
    const rig = this.rig();
    if (rig) rig.visible = true;
  }

  frame(frame: FrameInfo, dt: number, shown: ViewName): void {
    const { craft } = this;
    if (!this.begun) {
      this.inFlight = shown === 'cruise' && this.kind !== 'title' && this.kind !== 'dock';
      const ready = this.inFlight ? craft.flight?.live : craft.stageArgs;
      if (!ready) {
        this.showNothing();
        return;
      }
      this.begin(frame);
    } else this.time += dt;

    this.plan(this.time);
    if (this.inFlight) this.shootFlight(frame, dt);
    else this.shootStage(frame, dt);
    if (this.kind === 'swallowed') this.swallow(frame);
    this.settle();
  }

  /* ---------- setting up ---------- */

  private async loadTitle(): Promise<void> {
    const { craft } = this;
    const spec = this.context.spec ?? fxSunlike;
    const { ship, run } = DEFAULT_BALANCE;
    const { view } = craft.stage!;
    craft.stageArgs = null;
    await view.load(spec);
    if (craft.current !== this) return;
    const state = transitSim.create(spec, { lane: 1, w: 0.3 }, ship, run.start, DEFAULT_BALANCE);
    craft.stageArgs = { prev: state, curr: state, frame: { alpha: 1, dt: 0, time: 0 } };
  }

  private showNothing(): void {
    const { stage } = this.craft;
    // Until the title's system is there: an empty, dark picture.
    this.craft.show(new Scene(), this.camera);
    this.craft.grade(0, stage!.post.aberration, 0);
  }

  private begin(frame: FrameInfo): void {
    const { craft, start, ship, heading } = this;
    this.begun = true;
    if (this.inFlight) {
      const { pose } = craft;
      poseOfFlight(craft.flight!.view.camera as PerspectiveCamera, pose.position, start);
      ship.set(0, 0, 0);
      flightToMap(heading.copy(pose.heading));
      this.beta = pose.beta;
    } else {
      const { view } = craft.stage!;
      craft.drawStage(frame, 0);
      const { curr } = craft.stageArgs!;
      ship.set(curr.x, curr.y, 0);
      const p = Math.hypot(curr.px, curr.py);
      if (p > 0) heading.set(curr.px / p, curr.py / p, 0);
      this.beta = p / Math.sqrt(1 + p * p);
      const drawn = view.scene.getObjectByName('ship');
      if (drawn) ship.copy(drawn.position);
      this.scale = shipScale(drawn);
      poseOfMap(view.camera as OrthographicCamera, ship, start);
      view.setViewer(this.viewer);
      craft.stopCulling();
    }
    if (this.kind === 'dock') this.station = findStation(craft.stage!.view.scene);
    if (this.kind === 'destroyed') {
      this.wreck = new Wreck(craft.ctx);
      if (this.inFlight) this.wreck.object.scale.setScalar(UNITS_PER_SU);
      // The wreck is built with +Y up; on the map that is +Z.
      else this.wreck.object.quaternion.copy(QUARTER);
      const { scene } = this.inFlight ? craft.flight!.view : craft.stage!.view;
      scene.add(this.wreck.object);
      const rig = this.rig();
      if (rig) rig.visible = false;
    }
    if (this.kind === 'swallowed') {
      const quad = new ScreenQuad('swallowed', swallowFrag, swallowUniforms(), IN_FRONT);
      const scene = new Scene();
      scene.add(quad.object);
      this.hole = { scene, quad };
    }
  }

  private rig() {
    return this.inFlight ? this.craft.flight?.view.scene.getObjectByName('ship-rig') : undefined;
  }

  /* ---------- where the camera goes ---------- */

  private plan(t: number): void {
    const { start, goal, pose, ship, subject, heading, viewer } = this;
    const calm = this.context.calm ?? false;
    const drift = calm ? TUNING.calmDrift : 1;
    const course = Math.atan2(heading.x, heading.y);
    Object.assign(goal, start);
    subject.copy(ship);
    viewer.ship.position.copy(ship);
    viewer.ship.heading.copy(heading);
    viewer.ship.scale = this.scale;
    viewer.ship.beta = this.beta;
    let share = 1;

    switch (this.kind) {
      case 'destroyed': {
        const T = TUNING.destroyed;
        const back = 1 - Math.exp((-t / T.reach) * drift);
        setPose(goal, course + 0.5 + T.turn * t * drift, T.pitch, mix(T.near, T.far, back), T.lens);
        share = calm ? 1 : ease(0, T.leave, t + T.leave * 0.35);
        break;
      }
      case 'starved': {
        const T = TUNING.starved;
        const away = ease(-T.seconds * 0.35, T.seconds, t * drift);
        const height = T.near * (T.far / T.near) ** away;
        setPose(goal, course + 0.3 + T.turn * t * drift, T.pitch, height, T.lens);
        goal.y = 0.1;
        share = calm ? 1 : ease(0, T.leave, t);
        viewer.ship.position.addScaledVector(heading, T.drift * t * drift);
        viewer.ship.beta = this.beta * Math.exp(-t * 1.2);
        subject.copy(viewer.ship.position);
        break;
      }
      case 'swallowed': {
        const T = TUNING.swallowed;
        setPose(goal, start.yaw, mix(start.pitch, T.pitch, 0.8), 1, T.lens);
        goal.logHeight = start.logHeight + Math.log(T.height);
        share = calm ? 0 : ease(0, T.seconds, t);
        break;
      }
      case 'dock':
        share = this.planDock(t, drift, calm);
        break;
      case 'title': {
        const T = TUNING.title;
        setPose(goal, 0.5 + T.turnRate * t * drift, T.pitch, T.height, T.lens);
        goal.y = T.low;
        subject.set(0, 0, 0);
        break;
      }
    }
    mixPose(start, goal, share, pose);
    viewer.ship.level = share;
    // Bodies that stand differently in the flight, such as the diner, turn to that stance with the camera.
    viewer.modeBlend = this.kind === 'dock' ? share : 0;
    viewer.shade = this.kind === 'swallowed' ? 1 - share : 0;
  }

  private planDock(t: number, drift: number, calm: boolean): number {
    const T = TUNING.dock;
    const { goal, ship, subject, heading, place, viewer, craft } = this;
    const { curr } = craft.stageArgs!;
    const { spec } = curr;
    const at = spec.dock ? spec.bodies[spec.dock.body] : undefined;
    const body = { x: 0, y: 0, vx: 0, vy: 0, radius: 6 };
    if (at) transitSim.bodyState(spec, at.id, curr.t, body);
    const share = calm ? 1 : ease(0, T.leave, t);
    place.set(body.x, body.y, 0);

    // The camera ends up looking past the station at the largest black hole, or at the stage centre.
    const heart = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
    let largest = 0;
    for (const b of spec.bodies)
      if (b.visual.type === 'blackHole' && b.radius > largest) {
        largest = b.radius;
        transitSim.bodyState(spec, b.id, curr.t, heart);
      }
    const facing = Math.atan2(heart.x - body.x, heart.y - body.y);
    const orbit = T.halfOrbit * Math.exp(-(t * drift) / T.orbit) * (calm ? 0 : 1);
    const sway = T.sway * drift * Math.sin(T.swayRate * t);
    setPose(goal, facing - orbit + sway, T.pitch, T.height * body.radius, T.lens);
    goal.y = T.low;
    goal.yaw = nearest(goal.yaw, 0);
    this.upright.setFromAxisAngle(UP, -facing).multiply(QUARTER);
    subject.lerpVectors(ship, place, share);

    // The mat is on the camera's side at the end, a little to the right, so the saucer is never hidden.
    const side = facing + 2.55;
    const slide = calm ? 1 : ease(0, T.slide, t);
    const reach = T.mat * body.radius;
    const saucer = viewer.ship;
    saucer.position
      .set(Math.sin(side) * reach, Math.cos(side) * reach, T.matLift * body.radius)
      .add(place);
    const mat = this.station?.getObjectByName('landing-mat');
    if (mat) saucer.position.copy(mat.getWorldPosition(this.seat)).z += T.hover;
    saucer.position.lerpVectors(ship, saucer.position, slide);
    saucer.heading
      .set(-Math.sin(side), -Math.cos(side), 0)
      .lerp(heading, 1 - slide)
      .normalize();
    saucer.beta = this.beta * (1 - slide);
    saucer.scale = mix(this.scale, 1, slide);
    return share;
  }

  /* ---------- drawing ---------- */

  private shootStage(frame: FrameInfo, dt: number): void {
    const { craft, viewer, camera, pose, subject } = this;
    const stage = craft.stage!;
    aim(pose, subject, stage.host.aspect, camera);
    const tilt = clamp01(pose.pitch / (Math.PI / 2));
    craft.flatten(clamp01(viewer.ship.level));
    if (this.kind === 'title' || this.kind === 'dock') craft.hideZones(clamp01(viewer.ship.level));
    if (this.station)
      this.station.quaternion.slerpQuaternions(FLAT, this.upright, viewer.ship.level);
    const pan = this.kind === 'title' ? TUNING.title.pan : TUNING.paintingPan;
    viewer.backdrop.x = this.ship.x + 260 * Math.sin(pose.yaw);
    viewer.backdrop.y = this.ship.y + pan * tilt;
    viewer.backdrop.viewHeight = Math.exp(pose.logHeight);
    flightToMap(this.light.position.copy(SHIP_LIGHT.offset)).add(viewer.ship.position);
    viewer.ship.lightShare = 0.35 * viewer.ship.level;
    if (this.kind === 'title') craft.stageArgs!.curr.t += dt;
    craft.ctx.shared.uRelBeta.value = 0;
    this.updateWreck(frame, dt, this.ship, 1, camera);
    craft.drawStage(frame, dt);
    craft.show(stage.view.scene, camera);
    this.grade(0);
  }

  private shootFlight(frame: FrameInfo, dt: number): void {
    const { craft, probe, pose, subject } = this;
    const { view } = craft.flight!;
    const camera = view.camera as PerspectiveCamera;
    aim(pose, subject, camera.aspect, probe);
    // The view's own camera moves, so that its scenery layers follow. The next update puts it back.
    aimInFlight(probe, this.ship, craft.pose.position, camera);
    camera.fov = probe.fov;
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    craft.observeFlight(camera, Math.exp(-this.time * 1.2));
    this.updateWreck(frame, dt, craft.pose.position, UNITS_PER_SU, camera);
    view.prepare?.(frame);
    craft.show(view.scene, camera);
    this.grade(1);
  }

  private updateWreck(
    frame: FrameInfo,
    dt: number,
    at: Vector3,
    scale: number,
    camera: PerspectiveCamera,
  ): void {
    const { wreck, light, key } = this;
    if (!wreck) return;
    wreck.object.position.copy(at);
    key.copy(SHIP_LIGHT.offset);
    if (!this.inFlight) flightToMap(key);
    light.position.copy(key);
    wreck.update(
      this.time,
      scale,
      { time: frame.time, dt, lights: [light], camera, modeBlend: 1 },
      key.normalize(),
    );
  }

  private grade(look: number): void {
    const post = this.craft.grade(look, 0, 0);
    if (this.kind === 'starved') {
      const T = TUNING.starved;
      post.exposure *= mix(1, T.dark, ease(0.4, T.seconds * 0.6, this.time));
      this.craft.share(post);
    }
  }

  private swallow(frame: FrameInfo): void {
    const { craft, hole } = this;
    if (!hole) return;
    const { scene, camera } = craft.shownPicture!;
    const { uniforms } = hole.quad;
    const picture: Texture = craft.film(scene, camera);
    uniforms.tPicture.value = picture;
    uniforms.uClose.value = clamp01(this.time / TUNING.swallowed.seconds);
    uniforms.uWarp.value = this.context.calm ? 0 : 1;
    uniforms.uAspect.value = craft.stage!.host.aspect;
    craft.ctx.shared.uTime.value = frame.time;
    craft.show(hole.scene, camera);
  }

  private settle(): void {
    if (this.settled) return;
    const after =
      this.kind === 'swallowed'
        ? TUNING.swallowed.seconds
        : this.kind === 'dock'
          ? TUNING.dock.slide
          : Number.POSITIVE_INFINITY;
    if (this.time < after) return;
    this.settled = true;
    this.context.onSettled?.();
  }
}

const swallowUniforms = () => ({
  tPicture: { value: null as Texture | null },
  uClose: { value: 0 },
  uWarp: { value: 1 },
  uAspect: { value: 1 },
});

function findStation(scene: Scene): Object3D | null {
  let found: Object3D | null = null;
  scene.traverse((o) => {
    if (o.name.startsWith('station-')) found = o;
  });
  return found;
}

function setPose(p: CameraPose, yaw: number, pitch: number, height: number, lens: number): void {
  p.x = 0;
  p.y = 0;
  p.z = 0;
  p.yaw = yaw;
  p.pitch = pitch;
  p.roll = 0;
  p.logHeight = Math.log(height);
  p.lens = lens;
}

function mixPose(a: CameraPose, b: CameraPose, t: number, out: CameraPose): void {
  out.x = mix(a.x, b.x, t);
  out.y = mix(a.y, b.y, t);
  out.z = mix(a.z, b.z, t);
  out.yaw = mix(a.yaw, nearest(b.yaw, a.yaw), t);
  out.pitch = mix(a.pitch, b.pitch, t);
  out.roll = mix(a.roll, b.roll, t);
  out.logHeight = mix(a.logHeight, b.logHeight, t);
  out.lens = mix(a.lens, b.lens, t);
}

/** The same direction as `angle`, written as the value closest to `to`. */
const nearest = (angle: number, to: number): number =>
  angle - 2 * Math.PI * Math.round((angle - to) / (2 * Math.PI));
