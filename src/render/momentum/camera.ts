import { type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { attitudeOf, type FlightPose } from './pose';

export type CameraMode = 'target' | 'ship';

const TUNING = {
  back: 26,
  up: 7,
  /** The camera looks at a point this far ahead of the ship, so the ship sits below the centre. */
  look: 60,
  fov: { rest: 70, speed: 12, thrust: 7, fullW: 3, max: 92 },
  /** Pull-back while thrusting, cu. */
  surge: 1.6,
  thrustRate: 7,
  /** How fast the ship camera follows the nose, 1/s. */
  shipRate: 9,
  /** Seconds to swing from one camera to the other. */
  swap: 0.45,
  /** Inside this distance the target camera turns from the gate to straight ahead, cu. */
  nearGate: 400,
  /**
   * The picture trails sideways moves by this many seconds, and by this many cu at most. Less up and
   * down: the screen is wide, and the ship already sits below its middle with the meters under it.
   */
  lag: { seconds: 0.12, maxX: 8, maxY: 3 },
  shake: { size: 0.7, decay: 4, frequency: 29 },
  kick: { decay: 5, back: 0.3 },
};

const WORLD_UP = new Vector3(0, 1, 0);
const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/**
 * Two chase cameras that fade into each other. The target camera keeps the destination ahead and
 * the horizon level while the ship tumbles freely in front of it. The ship camera is fixed behind
 * the nose and rolls with the ship.
 */
export class FlightCamera {
  mode: CameraMode = 'target';
  private share = 0;
  private thrust = 0;
  private shake = 0;
  private kick = 0;
  private started = false;
  private readonly follow = new Quaternion();
  private readonly level = new Quaternion();
  private readonly turn = new Quaternion();
  private readonly lag = new Vector3();
  private readonly last = new Vector3();
  private readonly want = new Vector3();
  private readonly ahead = new Vector3();

  constructor(readonly camera: PerspectiveCamera) {}

  reset(): void {
    this.started = false;
    this.thrust = this.shake = this.kick = 0;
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

  /** `target` is the destination in world axes. */
  update(
    pose: FlightPose,
    target: Vector3,
    thrusting: boolean,
    dt: number,
    time: number,
    shakeSetting: number,
  ): void {
    const { camera, ahead, follow, level, turn, lag, want } = this;
    const { fov } = TUNING;
    const shipCam = this.mode === 'ship' ? 1 : 0;

    ahead.copy(target).sub(pose.position);
    const close = Math.min(1, Math.max(0, -ahead.z / TUNING.nearGate));
    ahead.normalize().multiplyScalar(close);
    ahead.z -= 1 - close;
    attitudeOf(ahead.normalize(), WORLD_UP, level);
    if (!this.started) {
      this.started = true;
      this.share = shipCam;
      follow.copy(pose.attitude);
      lag.set(0, 0, 0);
      this.last.copy(pose.position);
    }
    follow.slerp(pose.attitude, approach(TUNING.shipRate, dt));
    // Only sideways moves trail. Along the leg the ship would run away at these speeds.
    lag.add(this.last).sub(pose.position).setZ(0);
    const { seconds, maxX, maxY } = TUNING.lag;
    lag.multiplyScalar(Math.exp(-dt / seconds));
    lag.x = Math.min(maxX, Math.max(-maxX, lag.x));
    lag.y = Math.min(maxY, Math.max(-maxY, lag.y));
    this.last.copy(pose.position);
    this.thrust += ((thrusting ? 1 : 0) - this.thrust) * approach(TUNING.thrustRate, dt);
    const step = dt / TUNING.swap;
    this.share += Math.min(step, Math.max(-step, shipCam - this.share));
    this.kick *= 1 - approach(TUNING.kick.decay, dt);
    this.shake *= 1 - approach(TUNING.shake.decay, dt);

    const s = this.share * this.share * (3 - 2 * this.share);
    turn.slerpQuaternions(level, follow, s);
    const back = TUNING.back + TUNING.surge * this.thrust + TUNING.kick.back * this.kick;
    camera.position
      .set(0, TUNING.up, back)
      .applyQuaternion(turn)
      .add(pose.position)
      .addScaledVector(lag, 1 - s);
    want
      .set(0, 0, -TUNING.look)
      .applyQuaternion(turn)
      .add(pose.position)
      .addScaledVector(lag, 1 - s);
    camera.up.set(0, 1, 0).applyQuaternion(turn);
    camera.lookAt(want);
    const wobble = this.shake * shakeSetting * TUNING.shake.size;
    if (wobble > 0) {
      const a = time * TUNING.shake.frequency;
      camera.position.x += wobble * Math.sin(a);
      camera.position.y += wobble * Math.sin(a * 1.31 + 1.7);
    }
    const fast = Math.min(1, pose.w / fov.fullW);
    const wide = fov.rest + fov.speed * fast + fov.thrust * this.thrust + this.kick;
    camera.fov = Math.min(fov.max, wide);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
