import {
  Color,
  Group,
  Matrix4,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';
import type { CruiseState } from '@/contracts';
import type { LightInfo, RenderContext } from '../core/types';
import { createShip, type ShipView, type ShipVisualState } from '../ship';
import type { CruisePose } from './pose';

const TUNING = {
  /** The hull is 2 units wide in its own model; its collision radius in Cruise is 2 cu. */
  scale: 1.9,
  flipSeconds: 0.42,
  boostSeconds: 0.7,
  /** Lean on top of the ship's own banking, rad. It makes up for the tilt of the camera. */
  lean: 0.3,
  steerRate: 12,
};

/** The glow of the galactic centre: offset from the ship, cu, and colour. */
export const SHIP_LIGHT = {
  offset: new Vector3(-60, 70, -120),
  color: new Color(1, 0.86, 0.7),
} as const;

const RIGHT = new Vector3(1, 0, 0);

/** The saucer in the chase view, with the dodge flip on top of its own banking. */
export class ShipRig {
  readonly object = new Group();
  private readonly ship: ShipView;
  private readonly trail: Object3D | undefined;
  private flip = 0;
  private boost = 0;
  private steer = 0;
  private started = false;
  /** Turn rate that counts as steering hard, rad per real second. */
  fullTurn = 1;
  private readonly flipAxis = new Vector3(0, 0, -1);
  private readonly lastHeading = new Vector3();
  private readonly turn = new Quaternion();
  private readonly lean = new Quaternion();
  private readonly offset = new Matrix4();
  private readonly right = new Vector3();
  private readonly scratch = new Vector3();
  private readonly lights: LightInfo[] = [
    { position: new Vector3(), color: SHIP_LIGHT.color, intensity: 1, radius: 5 },
  ];
  private readonly look: ShipVisualState = {
    beta: 0,
    w: 0,
    heading: new Vector3(0, 0, -1),
    steer: 0,
    boosting: false,
    tethered: false,
    tetherDir: null,
    heat: 0,
    invuln: false,
    hullFraction: 1,
    mode: 'cruise',
  };

  constructor(ctx: RenderContext) {
    this.ship = createShip(ctx);
    this.object.name = 'ship-rig';
    this.object.matrixAutoUpdate = false;
    this.object.add(this.ship.object);
    this.trail = this.ship.object.getObjectByName('trail');
  }

  /** `dash` is the unit dodge direction, world axes. The saucer tips over toward it, once around. */
  startFlip(dash: Vector3, heading: Vector3): void {
    this.right.crossVectors(heading, this.scratch.set(0, 1, 0)).normalize();
    const sideways = dash.dot(this.right);
    const vertical = dash.y;
    this.flipAxis
      .copy(heading)
      .multiplyScalar(sideways)
      .addScaledVector(this.right, vertical)
      .normalize();
    if (this.flipAxis.lengthSq() < 0.5) this.flipAxis.copy(RIGHT);
    this.flip = TUNING.flipSeconds;
  }
  startBoost(): void {
    this.boost = TUNING.boostSeconds;
  }

  /** In flow the blue exhaust gives way to the gold trail of `CruiseEffects`. */
  showTrail(on: boolean): void {
    if (this.trail) this.trail.visible = on;
  }

  update(
    s: CruiseState,
    pose: CruisePose,
    camera: PerspectiveCamera,
    time: number,
    dt: number,
  ): void {
    const { look, ship, right } = this;
    if (!this.started) {
      this.started = true;
      this.lastHeading.copy(pose.heading);
    }
    right.crossVectors(pose.heading, this.scratch.set(0, 1, 0)).normalize();
    if (dt > 0) {
      const rate = this.scratch.subVectors(pose.heading, this.lastHeading).dot(right) / dt;
      const want = Math.min(1, Math.max(-1, rate / this.fullTurn));
      this.steer += (want - this.steer) * (1 - Math.exp(-TUNING.steerRate * dt));
    }
    this.lastHeading.copy(pose.heading);
    this.boost = Math.max(0, this.boost - dt);
    this.flip = Math.max(0, this.flip - dt);

    look.beta = pose.beta;
    look.w = pose.w;
    look.heading.copy(pose.heading);
    look.steer = this.steer;
    look.boosting = this.boost > 0;
    look.heat = pose.heat;
    look.invuln = s.invuln > 0;
    look.hullFraction = s.stats.maxHull > 0 ? s.res.hull / s.stats.maxHull : 1;
    this.lights[0]!.position.copy(pose.position).add(SHIP_LIGHT.offset);
    ship.object.position.copy(pose.position);
    ship.update(look, { time, dt, lights: this.lights, camera, modeBlend: 1 });

    // Turn and scale about the ship's own position, which stays a world position for its trail.
    const t = 1 - this.flip / TUNING.flipSeconds;
    const eased = this.flip > 0 ? t * t * (3 - 2 * t) : 0;
    this.turn
      .setFromAxisAngle(this.flipAxis, eased * 2 * Math.PI)
      .multiply(this.lean.setFromAxisAngle(pose.heading, TUNING.lean * this.steer));
    const p = pose.position;
    this.object.matrix
      .makeRotationFromQuaternion(this.turn)
      .multiply(this.offset.makeScale(TUNING.scale, TUNING.scale, TUNING.scale))
      .multiply(this.offset.makeTranslation(-p.x, -p.y, -p.z))
      .premultiply(this.offset.makeTranslation(p.x, p.y, p.z));
    this.object.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.ship.dispose();
  }
}
