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
import { toFront, toSharp } from '../core/sharp';
import type { LightInfo, RenderContext } from '../core/types';
import { createShip, type ShipView, type ShipVisualState } from '../ship';
import { LightCollector } from './collector';
import type { DressedHull } from './dressed';
import type { FlightPose } from './pose';
import { GasScoop } from './scoop';
import { SpinHoops } from './spin-hoops';
import { ShipTrim } from './trim';

type FlightState = momentum.FlightState;

const TUNING = {
  /** Drawn larger than it collides, so that its attitude can be read from the camera's distance. */
  scale: 2.9,
  /** Everything solid of it is within this distance of its middle, before that. */
  reach: 1.8,
  /** The lamp on the belly, as shares of its light: spent, coming back, near a rock, and just restored. */
  lamp: { dark: 0.04, part: 0.3, flash: 2, fade: 4, beat: 22 },
  /** How fast the engine's light follows the thrust, 1/s. */
  burn: 12,
  /** A dodge that goes toward a wing by at least this share rolls the hull once round, in this many seconds. */
  roll: { least: 0.38, seconds: 0.45 },
};

/** Where the nose is in the model. */
const AHEAD = new Vector3(0, 0, -1);

/** Which way a kick rolls the hull, by its share toward the right wing. Toward the roof or the belly it does not. */
export const rollSide = (aside: number): number =>
  Math.abs(aside) < TUNING.roll.least ? 0 : Math.sign(aside);

/** Once round the nose, toward the right for `way` 1: fast at first, and soft where it ends. `done` is 0 to 1. */
export function barrelRoll(
  attitude: Quaternion,
  way: number,
  done: number,
  out: Quaternion,
): Quaternion {
  return out.setFromAxisAngle(AHEAD, way * 2 * Math.PI * done * (2 - done)).premultiply(attitude);
}

/** The saucer in any attitude. Its own trail and banking are off: momentum flight draws its own fire. */
export class TumblingShip {
  readonly object = new Group();
  private readonly ship: ShipView;
  private readonly trail: Object3D | undefined;
  private readonly trim: ShipTrim;
  private readonly scoop: GasScoop;
  private readonly collector: LightCollector;
  private readonly hoops: SpinHoops;
  private readonly body: Object3D;
  private readonly level = new Quaternion();
  private burn = 0;
  private dressed: DressedHull | null = null;
  private flash = 0;
  /**
   * The hull's own fire: a jet, and hoops and sparks when it starts. They lie along the way of the old flight and not
   * along the nose, so a view with a drive of its own turns them off.
   */
  hasJet = true;
  /** The barrel roll of a dodge: which way, 1 with the right wing down, and the part of it that is done. */
  private readonly roll = { way: 0, done: 1 };
  private readonly spin = new Quaternion();
  private readonly wing = new Vector3();
  private readonly offset = new Matrix4();
  private readonly light = new Vector3(-60, 70, -120);
  private readonly lights: LightInfo[] = [
    { position: new Vector3(), color: new Color(1, 0.86, 0.7), intensity: 1, radius: 5 },
  ];
  /** How hot a star near by has made it, 0 to 1. */
  heat = 0;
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
    this.collector = new LightCollector(ctx);
    this.hoops = new SpinHoops(ctx);
    this.body.add(this.trim.object, this.scoop.object, this.hoops.object);
    this.body.add(this.collector.object);
    this.trail = this.ship.object.getObjectByName('trail');
    const { scale, reach } = TUNING;
    toSharp(this.body, { middle: this.ship.object, reach: scale * reach });
    // Its puffs, its shield and its trail are soft and can be large: they stay in the world.
    toFront(this.ship.object);
  }

  /** A hull of the look studies in place of the saucer, or null for the saucer. The caller puts it in the scene. */
  wear(hull: DressedHull | null): void {
    this.dressed = hull;
    this.object.visible = hull === null;
  }

  /** The dodge came back at once. */
  restored(): void {
    this.flash = 1;
  }

  /** A dodge kicked the ship along the unit vector `way`. Only the hull rolls: the nose stays where it is. */
  kicked(way: Vector3, { nose, up }: FlightPose): void {
    const side = rollSide(way.dot(this.wing.crossVectors(nose, up)));
    if (side !== 0) Object.assign(this.roll, { way: side, done: 0 });
  }

  /** Ends whatever the hull is in the middle of. */
  settle(): void {
    this.roll.done = 1;
    this.flash = 0;
    this.hoops.settle();
  }

  update(
    s: FlightState,
    pose: FlightPose,
    camera: PerspectiveCamera,
    time: number,
    dt: number,
    /** What shines on it besides its own lamp. */
    stars: LightInfo | readonly LightInfo[] = [],
    /** How much charge the gate of the course asks for. 0 without a star to gather light from. */
    asks = 0,
  ): void {
    const { look, ship, offset } = this;
    const p = pose.position;
    look.w = pose.w;
    look.beta = Math.tanh(pose.w);
    look.boosting = s.thrusting && this.hasJet;
    look.heat = this.heat;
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
    this.collector.update(s, asks, dt);
    this.hoops.update(pose.turn, dt);
    ship.update(look, {
      time,
      dt,
      lights: this.lights.concat(stars),
      camera,
      modeBlend: 1,
    });
    if (this.trail) this.trail.visible = false;
    const { roll, spin } = this;
    roll.done = Math.min(1, roll.done + dt / TUNING.roll.seconds);
    barrelRoll(pose.attitude, roll.way, roll.done, spin);
    const all = Array.isArray(stars) ? stars : [stars];
    this.dressed?.update(p, spin, s.thrusting && !pose.gravity, time, dt, all[0]);
    this.object.matrix
      // The model pitches its nose up by itself, for the old flight. Here the nose is where the ship points.
      .makeRotationFromQuaternion(this.level.copy(this.body.quaternion).invert().premultiply(spin))
      .multiply(offset.makeScale(TUNING.scale, TUNING.scale, TUNING.scale))
      .multiply(offset.makeTranslation(-p.x, -p.y, -p.z))
      .premultiply(offset.makeTranslation(p.x, p.y, p.z));
    this.object.matrixWorldNeedsUpdate = true;
  }

  /** The wheels of light that show what the ship turns against. */
  setWheels(on: boolean): void {
    this.hoops.object.visible = on;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.trim.dispose();
    this.scoop.dispose();
    this.collector.dispose();
    this.hoops.dispose();
    this.ship.dispose();
  }
}
