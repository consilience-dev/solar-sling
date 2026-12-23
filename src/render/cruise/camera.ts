import { type PerspectiveCamera, Vector3 } from 'three';
import type { CruisePose } from './pose';

const TUNING = {
  /** Behind and above the ship, cu (04-cruise-spec §7). */
  back: 14,
  up: 5,
  /** The camera aims at a point this far ahead, so the ship sits below the centre of the screen. */
  look: 46,
  fovRest: 70,
  fovFast: 82,
  /** How fast the view follows the heading, 1/s. The lag lets the ship slide toward the turn. */
  turnRate: 5.5,
  /** Share of the turn that tips the horizon, rad per rad/s of heading change. */
  roll: 0.3,
  maxRoll: 0.2,
  rollRate: 4,
  /** A dodge or boost moves the ship away from the camera for a moment, cu per cu. */
  followRate: 9,
  maxSlip: 9,
  kickDecay: 4.5,
  /** Target cam: largest angle between the view and the velocity, rad. */
  maxTargetAngle: 0.5,
  targetRate: 3.5,
  shakeDecay: 5,
  shakeSize: 0.55,
  shakeFrequency: 31,
  maxDt: 0.1,
};

const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const UP = new Vector3(0, 1, 0);

/** Chase camera. World up stays up, apart from a small lean into turns. */
export class ChaseCamera {
  /** Degrees added to the field of view by a boost or dodge. Decays by itself. */
  private kick = 0;
  private shake = 0;
  private roll = 0;
  private aim = 0;
  private started = false;
  private readonly forward = new Vector3(0, 0, -1);
  private readonly slip = new Vector3();
  private readonly lastHeading = new Vector3();
  private readonly right = new Vector3();
  private readonly want = new Vector3();
  private readonly scratch = new Vector3();

  constructor(readonly camera: PerspectiveCamera) {}

  reset(): void {
    this.started = false;
    this.kick = 0;
    this.shake = 0;
    this.roll = 0;
    this.aim = 0;
    this.slip.set(0, 0, 0);
  }

  punch(degrees: number): void {
    this.kick = Math.max(this.kick, degrees);
  }
  /** `amount` is 0..1. */
  jolt(amount: number): void {
    this.shake = Math.max(this.shake, amount);
  }
  /** Sideways movement that the camera should follow late, world axes, cu. */
  lag(offset: Vector3): void {
    this.slip.sub(offset).clampLength(0, TUNING.maxSlip);
  }

  /** `target` is where target cam looks, or null for the velocity camera. */
  update(
    pose: CruisePose,
    target: Vector3 | null,
    dtRaw: number,
    time: number,
    shakeSetting: number,
  ): void {
    const dt = Math.min(Math.max(dtRaw, 0), TUNING.maxDt);
    const { camera, forward, want, right, scratch } = this;
    if (!this.started) {
      this.started = true;
      forward.copy(pose.heading);
      this.lastHeading.copy(pose.heading);
    }
    this.aim += ((target ? 1 : 0) - this.aim) * approach(TUNING.targetRate, dt);
    want.copy(pose.heading);
    if (target && this.aim > 0) {
      scratch.subVectors(target, pose.position).normalize();
      const angle = Math.acos(Math.min(1, Math.max(-1, scratch.dot(want))));
      const share = angle > 1e-5 ? Math.min(1, TUNING.maxTargetAngle / angle) : 0;
      want.lerp(scratch, share * this.aim).normalize();
    }
    forward.lerp(want, approach(TUNING.turnRate, dt)).normalize();
    right.crossVectors(forward, UP).normalize();

    const turn = dt > 0 ? scratch.subVectors(pose.heading, this.lastHeading).dot(right) / dt : 0;
    this.lastHeading.copy(pose.heading);
    const wantRoll = Math.min(TUNING.maxRoll, Math.max(-TUNING.maxRoll, turn * TUNING.roll));
    if (dt > 0) this.roll += (wantRoll - this.roll) * approach(TUNING.rollRate, dt);

    this.slip.multiplyScalar(1 - approach(TUNING.followRate, dt));
    this.kick *= 1 - approach(TUNING.kickDecay, dt);
    this.shake *= 1 - approach(TUNING.shakeDecay, dt);

    camera.position
      .copy(pose.position)
      .add(this.slip)
      .addScaledVector(forward, -TUNING.back)
      .addScaledVector(UP, TUNING.up);
    const wobble = this.shake * shakeSetting * TUNING.shakeSize;
    if (wobble > 0) {
      const t = time * TUNING.shakeFrequency;
      camera.position.addScaledVector(right, wobble * Math.sin(t));
      camera.position.y += wobble * Math.sin(t * 1.31 + 1.7);
    }
    scratch.copy(pose.position).add(this.slip).addScaledVector(forward, TUNING.look);
    camera.up.copy(UP).applyAxisAngle(forward, this.roll);
    camera.lookAt(scratch);
    camera.fov = TUNING.fovRest + (TUNING.fovFast - TUNING.fovRest) * pose.beta ** 2 + this.kick;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
