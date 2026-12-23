import {
  Color,
  ConeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  type PerspectiveCamera,
  Vector3,
} from 'three';
import type { momentum } from '@/sim';
import type { LightInfo, RenderContext } from '../core/types';
import { createShip, type ShipView, type ShipVisualState } from '../ship';
import { NOSE } from './hud';
import type { FlightPose } from './pose';

type FlightState = momentum.FlightState;

const TUNING = {
  /** Drawn larger than it collides, so that its attitude can be read from the camera's distance. */
  scale: 2.9,
  /** An amber beak on the rim, because a round ship has no front of its own. */
  beak: { radius: 0.17, length: 0.62, at: 1.12, height: 0.02 },
};

/** The saucer in any attitude. Its own trail and banking are off: momentum flight draws its own fire. */
export class TumblingShip {
  readonly object = new Group();
  private readonly ship: ShipView;
  private readonly trail: Object3D | undefined;
  private readonly beak: Mesh<ConeGeometry, MeshBasicMaterial>;
  private readonly beakOffset = new Vector3();
  private readonly offset = new Matrix4();
  private readonly light = new Vector3(-60, 70, -120);
  private readonly lights: LightInfo[] = [
    { position: new Vector3(), color: new Color(1, 0.86, 0.7), intensity: 1, radius: 5 },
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

  constructor(
    ctx: RenderContext,
    private readonly maxHull: number,
  ) {
    this.ship = createShip(ctx);
    this.object.matrixAutoUpdate = false;
    this.object.add(this.ship.object);
    const { radius, length, at, height } = TUNING.beak;
    this.beak = new Mesh(
      new ConeGeometry(radius, length, 20).rotateX(-Math.PI / 2).scale(1, 0.55, 1),
      new MeshBasicMaterial({ color: NOSE }),
    );
    this.beak.name = 'beak';
    this.beakOffset.set(0, height, -at);
    this.object.add(this.beak);
    this.trail = this.ship.object.getObjectByName('trail');
  }

  update(
    s: FlightState,
    pose: FlightPose,
    camera: PerspectiveCamera,
    time: number,
    dt: number,
  ): void {
    const { look, ship, offset } = this;
    const p = pose.position;
    look.w = pose.w;
    look.beta = Math.tanh(pose.w);
    look.boosting = s.thrusting;
    look.invuln = s.invuln > 0;
    look.hullFraction = s.hull / this.maxHull;
    this.lights[0]!.position.copy(this.light).add(p);
    ship.object.position.copy(p);
    this.beak.visible = !pose.gravity;
    this.beak.position.copy(p).add(this.beakOffset);
    ship.update(look, { time, dt, lights: this.lights, camera, modeBlend: 1 });
    if (this.trail) this.trail.visible = false;
    this.object.matrix
      .makeRotationFromQuaternion(pose.attitude)
      .multiply(offset.makeScale(TUNING.scale, TUNING.scale, TUNING.scale))
      .multiply(offset.makeTranslation(-p.x, -p.y, -p.z))
      .premultiply(offset.makeTranslation(p.x, p.y, p.z));
    this.object.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.beak.geometry.dispose();
    this.beak.material.dispose();
    this.ship.dispose();
  }
}
