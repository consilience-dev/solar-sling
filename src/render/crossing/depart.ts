import { type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { CourseBody } from '../momentum/leaving';
import { attitudeOf, type FlightPose } from '../momentum/pose';
import { ease, easeRate } from './moment';

const TUNING = {
  /** The ship is on the crossing's own line after this long, s. */
  line: 1.4,
  /** Nose, roof and camera have come round sooner, because the sky closes fast, s. */
  turn: 0.9,
};

/** The last picture of a flight, world axes. */
export interface Departure {
  /** The ship: where it is, cu, how fast it goes, cu/s, and unit vectors along its nose and out of its roof. */
  position: Vector3;
  velocity: Vector3;
  nose: Vector3;
  up: Vector3;
  /** The flight's camera as it stood. */
  camera: Pick<PerspectiveCamera, 'position' | 'quaternion' | 'fov'>;
  /** What `FlightView.bodies()` gives: these fall behind and redden, and then go back to the flight. */
  bodies?: readonly CourseBody[];
}

/** Nose, roof and camera have come round this long after the gate, s. */
export const TURN = TUNING.turn;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Carries a ship from any way through the gate onto the crossing's line. At 0 s ship and camera are the flight's to
 * the last bit, and the ship keeps its speed. Everything is copied, so the flight may go on or be thrown away.
 */
export class Join {
  private readonly position: Vector3;
  private readonly velocity: Vector3;
  private readonly nose: Vector3;
  private readonly up: Vector3;
  private readonly attitude: Quaternion;
  /** The camera, and the way from the ship to it in its own axes. */
  private readonly sight: Quaternion;
  private readonly arm: Vector3;
  private readonly fov: number;
  private readonly offLine = new Vector3();
  private readonly offSpeed = new Vector3();
  private readonly step = new Vector3();
  private readonly q = new Quaternion();

  constructor({ position, velocity, nose, up, camera }: Departure) {
    this.position = position.clone();
    this.velocity = velocity.clone();
    this.nose = nose.clone();
    this.up = up.clone();
    this.attitude = attitudeOf(nose, up, new Quaternion());
    this.sight = camera.quaternion.clone();
    this.arm = camera.position.clone().sub(position).applyQuaternion(this.sight.clone().invert());
    this.fov = camera.fov;
  }

  /** `pose` and `camera` are on the crossing's line, `seconds` after the gate. Moves both back toward the flight. */
  apply(seconds: number, pose: FlightPose, camera: PerspectiveCamera): void {
    const { line, turn } = TUNING;
    if (seconds >= Math.max(line, turn)) return;
    const s = Math.max(0, seconds);
    this.applyCamera(ease(clamp(s / turn)), pose, camera);
    this.applyLine(s, pose);
    this.applyTurn(clamp(s / turn), pose);
    camera.position.add(pose.position);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Leaves in `camera.position` the way from the ship to the camera. The ship so keeps its place in the picture. */
  private applyCamera(share: number, pose: FlightPose, camera: PerspectiveCamera): void {
    const { arm, sight, step, q } = this;
    step
      .copy(camera.position)
      .sub(pose.position)
      .applyQuaternion(q.copy(camera.quaternion).invert());
    camera.quaternion.slerpQuaternions(sight, q.copy(camera.quaternion), share);
    camera.position.lerpVectors(arm, step, share).applyQuaternion(camera.quaternion);
    camera.fov = lerp(this.fov, camera.fov, share);
  }

  /** What is left of the ship's distance from the line, and of its other speed, dies away along a cubic. */
  private applyLine(s: number, pose: FlightPose): void {
    const { offLine, offSpeed } = this;
    const { line } = TUNING;
    const x = clamp(s / line);
    const rest = 1 - x;
    offSpeed.copy(this.velocity).sub(pose.velocity);
    offLine.copy(this.position).sub(pose.position).addScaledVector(pose.velocity, s);
    pose.position
      .addScaledVector(offLine, (1 + 2 * x) * rest * rest)
      .addScaledVector(offSpeed, line * x * rest * rest);
    pose.velocity
      .addScaledVector(offLine, (-6 * x * rest) / line)
      .addScaledVector(offSpeed, rest * (1 - 3 * x));
    if (pose.velocity.lengthSq() > 0) pose.course.copy(pose.velocity).normalize();
  }

  private applyTurn(x: number, pose: FlightPose): void {
    if (x >= 1) return;
    const { attitude, q } = this;
    // The whole turn goes round one axis of the ship.
    q.copy(attitude).invert().multiply(pose.attitude);
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const angle = 2 * Math.acos(Math.min(1, q.w));
    pose.turn
      .set(q.x, q.y, q.z)
      .normalize()
      .multiplyScalar((angle * easeRate(x)) / TUNING.turn);
    q.copy(pose.attitude);
    pose.attitude.slerpQuaternions(attitude, q, ease(x));
    if (x === 0) {
      pose.nose.copy(this.nose);
      pose.up.copy(this.up);
      return;
    }
    pose.nose.set(0, 0, -1).applyQuaternion(pose.attitude);
    pose.up.set(0, 1, 0).applyQuaternion(pose.attitude);
  }
}
