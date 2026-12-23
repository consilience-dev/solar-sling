import { type PerspectiveCamera, Vector3 } from 'three';
import type { FlightPose } from './pose';

/** `ring` looks at the locked ring, like Rocket League's ball cam. `free` looks where the ship is going. */
export type CameraMode = 'ring' | 'free';

/** The camera's values under Rocket League's names and in its units, so that hands bring their own. */
export interface CameraValues {
  /** Degrees from side to side of a 16:9 picture. */
  fov: number;
  /** Behind and above the ship, in Rocket League's units: a car is 118 long, and so is the ship. */
  distance: number;
  height: number;
  /** Degrees. Below 0 the camera looks down. */
  angle: number;
  /** 1 is a camera bolted to the ship. Less lets the ship run ahead a little on a hard push. */
  stiffness: number;
  /** How fast the right stick swings the view. */
  swivelSpeed: number;
  /** How fast the view turns to another ring or to the other camera. */
  transitionSpeed: number;
}

/** A common set among competitive players. */
export const CAMERA_VALUES: Readonly<CameraValues> = {
  fov: 110,
  distance: 270,
  height: 100,
  angle: -4,
  stiffness: 0.45,
  swivelSpeed: 2.5,
  transitionSpeed: 1,
};
/** Lowest, highest and step, for sliders. */
export const CAMERA_RANGES: Readonly<
  Record<keyof CameraValues, readonly [number, number, number]>
> = {
  fov: [60, 110, 1],
  distance: [100, 400, 10],
  height: [40, 200, 10],
  angle: [-15, 0, 1],
  stiffness: [0, 1, 0.05],
  swivelSpeed: [1, 10, 0.1],
  transitionSpeed: [1, 2, 0.1],
};

const TUNING = {
  /** cu for one of Rocket League's units: the ship is drawn 5.8 cu long. */
  unit: 5.8 / 118,
  /** Seconds for a transition at speed 1. */
  transition: 0.4,
  /** Wider while thrusting, degrees up and down, and never wider than this. */
  wide: { thrust: 4, max: 95 },
  /** Pull-back while thrusting, cu. */
  surge: 0.8,
  thrustRate: 7,
  free: {
    /** The view turns to a new course over about this long, s. */
    seconds: 0.2,
    /** Below the first speed the view follows the nose, above the second the course, cu/s. */
    nose: 30,
    course: 90,
  },
  /** Never straight up or down, where left and right lose their meaning, rad. */
  steepest: 1.1,
  /** The view swings no faster than this, so that a ring passing overhead does not spin it, rad/s. */
  swing: 4.5,
  look: {
    /** Radians per second for each point of swivel speed, and how it slows down at the end, 1/s. */
    perPoint: 1.9,
    settle: 14,
    /** How far pushing the stick forward tilts the view up, rad. */
    up: 0.75,
  },
  /**
   * After a change of speed the camera trails for this many seconds at stiffness 0, and by this many cu
   * at most: sideways, up and down, and back or closer along the view. Little up and down or
   * closer, because the ship already sits below the middle and both push it further down.
   */
  lag: { seconds: 0.24, maxX: 4, maxY: 0.8, back: 3.5, closer: 0.8, rate: 9 },
  shake: { size: 0.4, decay: 4, frequency: 29 },
  kick: { decay: 5, back: 0.15 },
};

const TURN = 2 * Math.PI;
const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const clamp = (x: number, most: number) => Math.min(most, Math.max(-most, x));
/** The short way round, -pi to pi. */
const wrap = (a: number) => a - TURN * Math.round(a / TURN);

/** Where a camera looks: yaw 0 is along the course (-z), to the right is positive, pitch is up. */
interface Heading {
  yaw: number;
  pitch: number;
}
const headingOf = (d: Vector3, out: Heading): void => {
  const flat = Math.hypot(d.x, d.z);
  if (flat > 1e-6) out.yaw = Math.atan2(d.x, -d.z);
  out.pitch = clamp(Math.atan2(d.y, flat), TUNING.steepest);
};

/**
 * The chase camera. The up of the course is always up: it never rolls with the ship, and the turning of
 * the ship never moves it.
 */
export class FlightCamera {
  values: CameraValues = { ...CAMERA_VALUES };
  private view: CameraMode = 'ring';
  private thrust = 0;
  private shake = 0;
  private kick = 0;
  private started = false;
  /** Share of a transition that is done. */
  private turned = 1;
  private readonly from: Heading = { yaw: 0, pitch: 0 };
  private readonly goal: Heading = { yaw: 0, pitch: 0 };
  private readonly now: Heading = { yaw: 0, pitch: 0 };
  private readonly nose: Heading = { yaw: 0, pitch: 0 };
  private readonly course: Heading = { yaw: 0, pitch: 0 };
  private readonly stick = { x: 0, y: 0 };
  private readonly look: Heading = { yaw: 0, pitch: 0 };
  private readonly calm = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly ahead = new Vector3();
  private readonly at = new Vector3();

  constructor(readonly camera: PerspectiveCamera) {}

  get mode(): CameraMode {
    return this.view;
  }
  set mode(mode: CameraMode) {
    if (mode === this.view) return;
    this.view = mode;
    this.swing();
  }

  /** The target is about to change: turn to it smoothly. */
  swing(): void {
    this.turned = 0;
    Object.assign(this.from, this.now);
  }
  reset(): void {
    this.started = false;
    this.turned = 1;
    this.thrust = this.shake = this.kick = 0;
    this.look.yaw = this.look.pitch = 0;
  }
  /** The right stick, each -1 to 1: right and pulled back are positive. */
  setLook(x: number, y: number): void {
    this.stick.x = clamp(x, 1);
    this.stick.y = -clamp(y, 1);
  }
  /** `amount` 0..1. */
  jolt(amount: number): void {
    this.shake = Math.max(this.shake, amount);
  }
  punch(degrees: number): void {
    this.kick = Math.max(this.kick, degrees);
  }

  /** Which way the player sees as right and up, in the axes of the leg. */
  axes(): { right: [number, number, number]; up: [number, number, number] } {
    const m = this.camera.matrixWorld.elements;
    return { right: [m[0]!, m[1]!, -m[2]!], up: [m[4]!, m[5]!, -m[6]!] };
  }

  /** `target` is the middle of the locked ring in world axes. */
  update(
    pose: FlightPose,
    target: Vector3,
    thrusting: boolean,
    dt: number,
    time: number,
    shakeSetting: number,
  ): void {
    const { camera, values, now, look, right, up, ahead, at } = this;
    const { wide, unit } = TUNING;
    this.aim(pose, target, dt);
    this.swivel(dt);
    this.thrust += ((thrusting ? 1 : 0) - this.thrust) * approach(TUNING.thrustRate, dt);
    this.kick *= 1 - approach(TUNING.kick.decay, dt);
    this.shake *= 1 - approach(TUNING.shake.decay, dt);

    const yaw = now.yaw + look.yaw;
    const pitch = clamp(now.pitch + look.pitch, TUNING.steepest);
    right.set(Math.cos(yaw), 0, Math.sin(yaw));
    ahead.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    up.crossVectors(right, ahead);

    // The camera flies with the speed of a moment ago, so a kick shows the ship moving off.
    const { seconds, maxX, maxY, back: farther, closer, rate } = TUNING.lag;
    this.calm.lerp(pose.velocity, approach(rate, dt));
    at.copy(this.calm)
      .sub(pose.velocity)
      .multiplyScalar(seconds * (1 - values.stiffness));
    const x = clamp(at.dot(right), maxX);
    const y = clamp(at.dot(up), maxY);
    const z = Math.min(closer, Math.max(-farther, at.dot(ahead)));
    const back = values.distance * unit + TUNING.surge * this.thrust + TUNING.kick.back * this.kick;
    camera.position
      .copy(pose.position)
      .addScaledVector(right, x)
      .addScaledVector(up, values.height * unit + y)
      .addScaledVector(ahead, z - back);
    const down = (-values.angle * Math.PI) / 180;
    at.copy(camera.position)
      .addScaledVector(ahead, Math.cos(down))
      .addScaledVector(up, -Math.sin(down));
    camera.up.copy(up);
    camera.lookAt(at);

    const wobble = this.shake * shakeSetting * TUNING.shake.size;
    if (wobble > 0) {
      const a = time * TUNING.shake.frequency;
      camera.position.addScaledVector(right, wobble * Math.sin(a));
      camera.position.addScaledVector(up, wobble * Math.sin(a * 1.31 + 1.7));
    }
    const upright = (360 / Math.PI) * Math.atan(Math.tan((values.fov * Math.PI) / 360) / (16 / 9));
    camera.fov = Math.min(wide.max, upright + wide.thrust * this.thrust + this.kick);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Turns `now` toward the ring or the course of the ship. */
  private aim(pose: FlightPose, target: Vector3, dt: number): void {
    const { now, goal, from, course, at } = this;
    const { free, swing } = TUNING;
    if (!this.started) this.calm.copy(pose.velocity);
    // A slow ship is about to turn round, so the view turns with its nose.
    const speed = pose.velocity.length();
    const share = Math.min(1, Math.max(0, (speed - free.nose) / (free.course - free.nose)));
    headingOf(pose.nose, this.nose);
    if (share > 0) headingOf(pose.velocity, goal);
    const yaw = this.nose.yaw + wrap(goal.yaw - this.nose.yaw) * share;
    const pitch = this.nose.pitch + (goal.pitch - this.nose.pitch) * share;
    const k = this.started ? approach(1 / free.seconds, dt) : 1;
    course.yaw += wrap(yaw - course.yaw) * k;
    course.pitch += (pitch - course.pitch) * k;
    if (this.view === 'free') Object.assign(goal, course);
    else headingOf(at.copy(target).sub(pose.position), goal);

    if (!this.started) {
      this.started = true;
      Object.assign(now, goal);
      return;
    }
    if (this.turned < 1) {
      const { transitionSpeed } = this.values;
      this.turned = Math.min(1, this.turned + (dt * transitionSpeed) / TUNING.transition);
      const s = this.turned * this.turned * (3 - 2 * this.turned);
      now.yaw = from.yaw + wrap(goal.yaw - from.yaw) * s;
      now.pitch = from.pitch + (goal.pitch - from.pitch) * s;
      return;
    }
    const most = swing * dt;
    now.yaw += clamp(wrap(goal.yaw - now.yaw), most);
    now.pitch += clamp(goal.pitch - now.pitch, most);
  }

  /** The right stick: sideways looks left and right, back looks behind, forward tilts the view up. */
  private swivel(dt: number): void {
    const { stick, look } = this;
    const { perPoint, settle, up } = TUNING.look;
    let yaw = (stick.x * Math.PI) / 2;
    if (stick.y < 0) {
      // Straight back is behind on either side, so it goes on the way it is already turned.
      const side = Math.abs(stick.x) > 0.2 ? Math.sign(stick.x) : look.yaw < 0 ? -1 : 1;
      const reach = Math.min(1, Math.hypot(stick.x, stick.y));
      yaw = side * reach * Math.atan2(Math.abs(stick.x), stick.y);
    }
    const pitch = Math.max(0, stick.y) * up;
    const most = this.values.swivelSpeed * perPoint * dt;
    const k = approach(settle, dt);
    look.yaw = look.yaw + clamp((yaw - look.yaw) * k, most);
    look.pitch += clamp((pitch - look.pitch) * k, most);
  }
}
