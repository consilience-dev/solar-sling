import {
  Color,
  Group,
  Matrix4,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';
import type { momentum } from '@/sim';
import type { LightInfo, RenderContext } from '../core/types';
import { createShip, type ShipView, type ShipVisualState } from '../ship';
import type { FlightPose } from './pose';
import { GasScoop } from './scoop';
import { ShipTrim } from './trim';

type FlightState = momentum.FlightState;

const TUNING = {
  /** Drawn larger than it collides, so that its attitude can be read from the camera's distance. */
  scale: 2.9,
  /** The lamp on the belly, as shares of its light: spent, coming back, near a rock, and just restored. */
  lamp: { dark: 0.04, part: 0.3, flash: 2, fade: 4, beat: 22 },
  /** How fast the engine's light follows the thrust, 1/s. */
  burn: 12,
};

/** The saucer in any attitude. Its own trail and banking are off: momentum flight draws its own fire. */
export class TumblingShip {
  readonly object = new Group();
  private readonly ship: ShipView;
  private readonly trail: Object3D | undefined;
  private readonly trim: ShipTrim;
  private readonly scoop: GasScoop;
  private readonly body: Object3D;
  private readonly level = new Quaternion();
  private burn = 0;
  private flash = 0;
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
    this.trim = new ShipTrim(ctx);
    // The parts sit on the hull itself, so that they move with it.
    this.body = this.ship.object.getObjectByName('hull')?.parent ?? this.ship.object;
    this.scoop = new GasScoop(ctx);
    this.body.add(this.trim.object, this.scoop.object);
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
    star?: LightInfo,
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
    const { dark, part, flash, fade, beat } = TUNING.lamp;
    this.flash *= Math.exp(-fade * dt);
    this.burn += ((s.thrusting ? 1 : 0) - this.burn) * (1 - Math.exp(-TUNING.burn * dt));
    // It beats while the belly faces a rock that could give the dodge back.
    const near = s.bellyNear ? part : 0;
    const ready = s.dodgeReady >= 1 ? 1 : dark + part * s.dodgeReady + near;
    const wave = s.bellyNear ? 1 + 0.6 * Math.sin(time * beat) : 1;
    this.trim.update(this.burn, ready * wave + flash * this.flash);
    this.scoop.update(s.mist, time, dt);
    ship.update(look, {
      time,
      dt,
      lights: star ? [...this.lights, star] : this.lights,
      camera,
      modeBlend: 1,
    });
    if (this.trail) this.trail.visible = false;
    this.object.matrix
      // The model pitches its nose up by itself, for the old flight. Here the nose is where the ship points.
      .makeRotationFromQuaternion(
        this.level.copy(this.body.quaternion).invert().premultiply(pose.attitude),
      )
      .multiply(offset.makeScale(TUNING.scale, TUNING.scale, TUNING.scale))
      .multiply(offset.makeTranslation(-p.x, -p.y, -p.z))
      .premultiply(offset.makeTranslation(p.x, p.y, p.z));
    this.object.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.trim.dispose();
    this.scoop.dispose();
    this.ship.dispose();
  }
}
