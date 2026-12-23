import { type PerspectiveCamera, Vector3 } from 'three';
import type { CruisePose } from './pose';

const TUNING = {
  /** Behind and above the ship, cu (04-cruise-spec §7). */
  back: 14,
  up: 5,
  /** The camera aims at a point this far ahead, so the ship sits below the centre of the screen. */
  look: 30,
  fovRest: 70,
  /** Added at full speed, and the most that speed, boosts and dodges reach together, degrees. */
  fovSpeed: 20,
  fovMax: 95,
  /** Rapidity at which the view is widest. */
  fullW: 3,
  /** The camera closes in at speed, so the wider view does not shrink the ship, cu. */
  closeIn: 3,
  /** A boost or dodge leaves the camera behind for a moment, cu per degree of kick. */
  surge: 0.35,
  /** How fast the view follows the heading, 1/s. The lag lets the ship slide toward the turn. */
  turnRate: 6.5,
  /** Tilt of the horizon in the hardest turn, rad. The ship leans further, see `rig.ts`. */
  roll: 0.3,
  rollRate: 4.5,
  /** The camera follows sideways movement this late, s, and never falls behind by more than this, cu. */
  lagSeconds: 0.18,
  maxLag: { across: 7.5, up: 3 },
  /** Raw lag is kept up to this, so that a long turn does not take long to recover from, cu. */
  lagMemory: 24,
  /** A longer step than this between two frames is a jump, not a flight, cu. */
  jump: 220,
  kickDecay: 4.5,
  /** A kick swells to its peak over this long, s. In one frame the whole picture would jump in scale. */
  kickAttack: 0.05,
  /** Target cam: largest angle between the view and the velocity, rad. */
  maxTargetAngle: 0.5,
  targetRate: 3.5,
  shakeDecay: 5,
  shakeSize: 0.55,
  shakeFrequency: 31,
  maxDt: 0.1,
};

const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const soften = (x: number, max: number) => max * Math.tanh(x / max);
const UP = new Vector3(0, 1, 0);

/** Chase camera with weight: it trails sideways moves, leans into turns and widens with speed. */
export class ChaseCamera {
  /** Degrees added to the field of view by a boost or dodge. Decays by itself. */
  private kick = 0;
  /** Peak that the kick is still swelling toward, or 0. */
  private kickPeak = 0;
  private shake = 0;
  private roll = 0;
  private aim = 0;
  private started = false;
  /** Turn rate that counts as steering hard, rad per real second. */
  fullTurn = 1;
  private readonly forward = new Vector3(0, 0, -1);
  private readonly behind = new Vector3();
  private readonly slip = new Vector3();
  private readonly lastPosition = new Vector3();
  private readonly lastHeading = new Vector3();
  private readonly right = new Vector3();
  private readonly want = new Vector3();
  private readonly scratch = new Vector3();

  constructor(readonly camera: PerspectiveCamera) {}

  reset(): void {
    this.started = false;
    this.kick = 0;
    this.kickPeak = 0;
    this.shake = 0;
    this.roll = 0;
    this.aim = 0;
    this.behind.set(0, 0, 0);
  }

  punch(degrees: number): void {
    this.kickPeak = Math.max(this.kickPeak, degrees);
  }
  /** `amount` is 0..1. */
  jolt(amount: number): void {
    this.shake = Math.max(this.shake, amount);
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
      this.lastPosition.copy(pose.position);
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
    const wantRoll = TUNING.roll * Math.min(1, Math.max(-1, turn / this.fullTurn));
    if (dt > 0) this.roll += (wantRoll - this.roll) * approach(TUNING.rollRate, dt);

    // Only movement across the view lags. Along it the ship would run away at these speeds.
    const { behind, slip } = this;
    scratch.subVectors(pose.position, this.lastPosition);
    this.lastPosition.copy(pose.position);
    if (scratch.length() < TUNING.jump)
      behind.sub(scratch).addScaledVector(forward, scratch.dot(forward));
    behind.clampLength(0, TUNING.lagMemory);
    if (dt > 0) behind.multiplyScalar(Math.exp(-dt / TUNING.lagSeconds));
    const across = behind.dot(right);
    slip
      .copy(right)
      .multiplyScalar(soften(across, TUNING.maxLag.across))
      .addScaledVector(UP, soften(behind.y, TUNING.maxLag.up));
    if (this.kickPeak > this.kick) {
      this.kick = Math.min(this.kickPeak, this.kick + (this.kickPeak / TUNING.kickAttack) * dt);
    } else {
      this.kickPeak = 0;
      this.kick *= 1 - approach(TUNING.kickDecay, dt);
    }
    this.shake *= 1 - approach(TUNING.shakeDecay, dt);

    const fast = Math.min(1, Math.atanh(Math.min(pose.beta, 0.9999)) / TUNING.fullW);
    camera.position
      .copy(pose.position)
      .add(slip)
      .addScaledVector(forward, TUNING.closeIn * fast - TUNING.back - TUNING.surge * this.kick)
      .addScaledVector(UP, TUNING.up);
    const wobble = this.shake * shakeSetting * TUNING.shakeSize;
    if (wobble > 0) {
      const t = time * TUNING.shakeFrequency;
      camera.position.addScaledVector(right, wobble * Math.sin(t));
      camera.position.y += wobble * Math.sin(t * 1.31 + 1.7);
    }
    scratch.copy(pose.position).add(slip).addScaledVector(forward, TUNING.look);
    camera.up.copy(UP).applyAxisAngle(forward, this.roll);
    camera.lookAt(scratch);
    camera.fov = Math.min(TUNING.fovMax, TUNING.fovRest + TUNING.fovSpeed * fast + this.kick);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
