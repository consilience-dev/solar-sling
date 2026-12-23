import {
  Color,
  ConeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  type PerspectiveCamera,
  TorusGeometry,
  Vector3,
} from 'three';
import type { momentum } from '@/sim';
import type { LightInfo, RenderContext } from '../core/types';
import { createShip, type ShipView, type ShipVisualState } from '../ship';
import { NOSE } from './hud';
import type { FlightPose } from './pose';

type FlightState = momentum.FlightState;

const DODGE = new Color(0.75, 0.95, 1);
const TUNING = {
  /** Drawn larger than it collides, so that its attitude can be read from the camera's distance. */
  scale: 2.9,
  /** An amber beak on the rim, because a round ship has no front of its own. */
  /** On the belly: it glows while the dodge is ready and is dark once it is spent. */
  ring: {
    radius: 0.7,
    tube: 0.045,
    height: -0.17,
    dark: 0.05,
    part: 0.3,
    ready: 2.2,
    flash: 5,
    fade: 4,
    beat: 22,
  },
  beak: { radius: 0.17, length: 0.62, at: 1.12, height: 0.02 },
};

/** The saucer in any attitude. Its own trail and banking are off: momentum flight draws its own fire. */
export class TumblingShip {
  readonly object = new Group();
  private readonly ship: ShipView;
  private readonly trail: Object3D | undefined;
  private readonly beak: Mesh<ConeGeometry, MeshBasicMaterial>;
  private readonly ring: Mesh<TorusGeometry, MeshBasicMaterial>;
  private readonly ringOffset = new Vector3(0, TUNING.ring.height, 0);
  private flash = 0;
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
    this.ring = new Mesh(
      new TorusGeometry(TUNING.ring.radius, TUNING.ring.tube, 8, 64).rotateX(Math.PI / 2),
      new MeshBasicMaterial(),
    );
    this.ring.name = 'dodge-ring';
    this.object.add(this.ring);
    this.trail = this.ship.object.getObjectByName('trail');
  }

  /** The dodge came back at once. */
  restored(): void {
    this.flash = 1;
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
    const { dark, part, ready, flash, fade } = TUNING.ring;
    this.flash *= Math.exp(-fade * dt);
    // It beats while the belly faces a rock that could give the dodge back.
    const beat = s.bellyNear ? 1 + 0.6 * Math.sin(time * TUNING.ring.beat) : 1;
    const glow =
      beat * (s.dodgeReady >= 1 ? ready : dark + part * s.dodgeReady + (s.bellyNear ? part : 0));
    this.ring.material.color.copy(DODGE).multiplyScalar(glow + flash * this.flash);
    this.ring.position.copy(p).add(this.ringOffset);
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
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.ship.dispose();
  }
}
