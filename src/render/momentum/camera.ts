import { type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { floorShare, GravityUp } from '../worlds/gravity-up';
import type { Floor } from './landmark-world';
import type { FlightPose } from './pose';

/** `ring` looks at the locked ring, like Rocket League's ball cam. `free` looks along the ship. */
export type CameraMode = 'ring' | 'free';
/** Where the free camera looks: along the ship's nose, or along its way. */
export type FreeLooks = 'nose' | 'travel';

/** The camera's values under Rocket League's names and in its units, so that hands bring their own. */
export interface CameraValues {
  /** Degrees from side to side of a 16:9 picture. */
  fov: number;
  /** Behind and above the ship, in Rocket League's units: a car is 118 long, and so is the ship. */
  distance: number;
  height: number;
  /** Degrees. Below 0 the camera looks down. */
  angle: number;
  /** 1 is a camera bolted to the ship. Less sits farther back at speed, and comes round to the nose later. */
  stiffness: number;
  /** How fast the right stick swings the view. */
  swivelSpeed: number;
  /** How fast the view turns to another ring or to the other camera. */
  transitionSpeed: number;
  /** The free camera comes round to the nose of a ship that swings on its sling over about this long, s. */
  swingSeconds: number;
}

/** A common set among competitive players. */
export const CAMERA_VALUES: Readonly<CameraValues> = {
  fov: 110,
  distance: 270,
  height: 100,
  angle: -4,
  stiffness: 0.65,
  swivelSpeed: 2.5,
  transitionSpeed: 1,
  swingSeconds: 0.25,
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
  swingSeconds: [0.1, 0.7, 0.05],
};

const TUNING = {
  /** cu for one of Rocket League's units: the ship is drawn 5.8 cu long. */
  unit: 5.8 / 118,
  /** Seconds for a swing at transition speed 1: to the other camera, and on to the next ring. */
  transition: { camera: 0.6, ring: 0.8 },
  /** Wider with the ship's speed alone: from the first speed, all of it at the second, cu/s. Never over `max`. */
  wide: { speed: 4, from: 300, to: 600, max: 95 },
  /** At stiffness 0 the camera sits this share farther back at this speed, cu/s, and gets there slowly, 1/s. */
  back: { most: 0.15, speed: 600, rate: 1.5 },
  free: {
    /** The view turns to a new course over about this long, s. */
    seconds: 0.2,
    /** Below the first speed the view follows the nose, above the second the course, cu/s. */
    nose: 30,
    course: 90,
  },
  /**
   * Along the nose the view may turn faster, rad/s: 150 degrees. It comes well after the hand, so that the ship is
   * seen to turn against a calm sky first. A view close behind the hand is one that a pilot starts to chase. It comes
   * round over about so many seconds at stiffness 0 and at 1.
   */
  nose: { swing: (150 * Math.PI) / 180, seconds: { loose: 0.7, stiff: 0.15 } },
  /** On the sling the ship itself goes round at up to 165 degrees a second, and the view must keep up: rad/s, and s after. */
  sling: { swing: (260 * Math.PI) / 180, after: 0.5 },
  /**
   * With hold of a star the ship goes round it at up to 100 degrees a second. The view keeps up within so many seconds,
   * and looks down so far that the edge of the star stands this far below the middle of the picture, rad.
   */
  star: { seconds: 0.1, edge: (17 * Math.PI) / 180, most: (40 * Math.PI) / 180 },
  /** Nearer to the ring than the first distance the camera looks along the course, beyond the second at the ring, cu. */
  through: [100, 300],
  /** The view turns no faster than this, rad/s, and starts and stops this softly, rad/s². */
  swing: 2.1,
  soft: 14,
  roof: {
    /** A ship that turns faster than this is busy, and the sky holds still, rad/s. */
    steady: 1,
    /** How soon the view notes that the ship is busy, and that it is steady again, 1/s. */
    busyRate: 30,
    steadyRate: 5,
    /** It settles by this share of what is left, 1/s, and never faster than `swing`. */
    settle: 4,
    /** With the roof this close to the line of sight there is no up to take from it: sine of 15 degrees. */
    least: 0.26,
  },
  /** The axis of the galaxy's disc in the world, and how fast its band comes level, 1/s. */
  galaxy: { axis: new Vector3(0, 1, 0), settle: 8 },
  /**
   * Near a world that is down the view looks this much further down at it, rad, and the camera keeps this far off its
   * ground, cu. A flight that begins over it has `first` steps to be level before it is seen. After the world, the galaxy takes over again once the view is level with it to this angle, rad.
   */
  floor: { down: (8 * Math.PI) / 180, clear: 2, level: 0.02, first: 80 },
  look: {
    /** Radians per second for each point of swivel speed, and how it slows down at the end, 1/s. */
    perPoint: 0.7,
    settle: 14,
    /** How far pushing the stick forward tilts the view up, rad. */
    up: 0.75,
  },
  /** Where the look stays as the stick leaves it: how fast it moves sideways and up, rad/s, and how far up or down, rad. */
  stays: { yaw: 2.1, pitch: 1.4, most: 1.3 },
  shake: { size: 0.4, decay: 4, frequency: 29 },
  kick: { decay: 5 },
};

/** The free camera comes round to the nose over about this long, s. */
export const followSeconds = ({ stiffness }: Readonly<Pick<CameraValues, 'stiffness'>>): number => {
  const { loose, stiff } = TUNING.nose.seconds;
  return loose + (stiff - loose) * stiffness;
};

const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const clamp = (x: number, most: number) => Math.min(most, Math.max(-most, x));
/**
 * What the view's up follows: the disc of the galaxy, so that its band lies level, on either face, or the ship's roof, once the ship is
 * steady or at every moment, or nothing.
 */
export type UpRule = 'galaxy' | 'gently' | 'always' | 'never';

const smooth = (x: number) => x * x * (3 - 2 * x);
const axis = new Vector3();
const flat = new Vector3();
const face = new Vector3();
const away = new Vector3();

/** Turns unit vector `v` toward `goal` by a share of the angle between them. Straight back goes round `up`. */
function toward(v: Vector3, goal: Vector3, share: number, up: Vector3): Vector3 {
  axis.crossVectors(v, goal);
  if (axis.lengthSq() < 1e-10) {
    if (v.dot(goal) > 0) return v;
    // The part of `up` that is square to `v`, or any way round where there is none.
    axis.copy(up).addScaledVector(v, -up.dot(v));
    if (axis.lengthSq() < 1e-6) axis.set(v.y, v.z, v.x).cross(v);
  }
  return v.applyAxisAngle(axis.normalize(), v.angleTo(goal) * share).normalize();
}

/**
 * The chase camera. Space has no up, so the camera carries one of its own from frame to frame, and no direction is
 * special to it. That up follows the roof of the ship or the disc of the
 * galaxy, by the `roof` rule.
 */
export class FlightCamera {
  values: CameraValues = { ...CAMERA_VALUES };
  /** The rule of each camera. */
  readonly roof: Record<CameraMode, UpRule> = { ring: 'galaxy', free: 'galaxy' };
  freeLooks: FreeLooks = 'nose';
  /** A world that may become down, as the ship sees it now. It only counts where the up follows the galaxy. */
  floor: Floor | null = null;
  /** Moves a place that is inside a star out of it, in world axes. The camera never stands inside one. */
  keepOut: ((place: Vector3) => void) | null = null;
  /** The right stick moves the look, and it stays there when the stick springs back. */
  lookStays = false;
  /** The ring camera looks at a body that the pilot picked, and never past it, however near it is. */
  isWatching = false;
  private readonly kept = { yaw: 0, pitch: 0 };
  /** The line of the sling is out, and the nose goes round with the ship. */
  isSwinging = false;
  /** The ship has hold of the star that is the floor. */
  hasStar = false;
  /** Seconds since it was. */
  private sinceSwing = Number.POSITIVE_INFINITY;
  private readonly gravity = new GravityUp();
  /** The up is the world's, or on its way back from it. */
  private isGrounded = false;
  private view: CameraMode = 'ring';
  /** The ship's speed as the picture shows it: slow to follow, so that no push is seen in it. */
  private pace = 0;
  private shake = 0;
  private kick = 0;
  private started = false;
  /** Nothing of this flight has been drawn yet. */
  private isNew = true;
  /** Share of a swing that is done, and how long it takes, s. */
  private turned = 1;
  private seconds = TUNING.transition.camera;
  /** How fast the view turns, rad/s. */
  private rate = 0;
  /** 1 while the ship holds still, 0 while it turns or rolls. */
  private steady = 1;
  /** Where the view looks without the right stick, and its up: unit vectors, square to each other. */
  private readonly sight = new Vector3(0, 0, -1);
  private readonly top = new Vector3(0, 1, 0);
  private readonly from = new Vector3(0, 0, -1);
  private readonly goal = new Vector3(0, 0, -1);
  private readonly course = new Vector3(0, 0, -1);
  private readonly way = new Vector3();
  private readonly lastNose = new Vector3();
  private readonly lastRoof = new Vector3();
  private readonly turn = new Quaternion();
  private readonly stick = { x: 0, y: 0 };
  /** What the right stick adds: to the right and up, rad. */
  private readonly look = { yaw: 0, pitch: 0 };
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly ahead = new Vector3();
  private readonly at = new Vector3();
  private readonly arm = new Vector3();
  private readonly arm2 = new Vector3();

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
  swing(to: keyof typeof TUNING.transition = 'camera'): void {
    this.turned = 0;
    this.seconds = TUNING.transition[to];
    this.from.copy(this.sight);
  }
  reset(): void {
    this.started = false;
    this.isNew = true;
    this.sinceSwing = Number.POSITIVE_INFINITY;
    this.isGrounded = false;
    this.gravity.reset();
    this.turned = 1;
    this.rate = 0;
    this.steady = 1;
    this.shake = this.kick = 0;
    this.look.yaw = this.look.pitch = 0;
    this.lookAhead();
  }
  /** Lets go of a look that stayed. */
  lookAhead(): void {
    this.kept.yaw = this.kept.pitch = 0;
  }
  /** The right stick, each -1 to 1: right and pulled back are positive. */
  setLook(x: number, y: number): void {
    this.stick.x = clamp(x, 1);
    this.stick.y = -clamp(y, 1);
  }
  /** Looks at once where the stick asks: another camera has already turned there. */
  snapLook(): void {
    Object.assign(this.look, this.stickLook());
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
  update(pose: FlightPose, target: Vector3, dt: number, time: number, shakeSetting: number): void {
    const { camera, values, sight, top, look, right, up, ahead, at } = this;
    const { wide, unit, back } = TUNING;
    const speed = pose.velocity.length();
    this.pace += (speed - this.pace) * (this.started ? approach(back.rate, dt) : 1);
    this.aim(pose, target, dt);
    this.settleUp(pose, dt);
    this.isNew = false;
    this.swivel(dt);
    this.kick *= 1 - approach(TUNING.kick.decay, dt);
    this.shake *= 1 - approach(TUNING.shake.decay, dt);

    // The stick looks round the view's own up, and then tilts.
    ahead.copy(sight).applyAxisAngle(top, -look.yaw);
    right.crossVectors(ahead, top).normalize();
    ahead.applyAxisAngle(right, look.pitch);
    up.crossVectors(right, ahead);

    // Bolted to the ship: neither thrust nor a change of speed moves the ship in the picture.
    const farther = 1 + back.most * (1 - values.stiffness) * Math.min(1, this.pace / back.speed);
    camera.position
      .copy(pose.position)
      .addScaledVector(up, values.height * unit)
      .addScaledVector(ahead, -values.distance * unit * farther);
    if (this.floor) this.keepOff(this.floor, pose.position);
    if (this.keepOut) this.comeOut(this.keepOut, pose.position);
    const down = (-values.angle * Math.PI) / 180 + this.floorDown(pose.position);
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
    const fast = Math.min(1, Math.max(0, (this.pace - wide.from) / (wide.to - wide.from)));
    camera.fov = Math.min(wide.max, upright + wide.speed * fast + this.kick);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Turns the sight toward the ring, or along the nose or the course of the ship, and carries the up along. */
  private aim(pose: FlightPose, target: Vector3, dt: number): void {
    const { sight, top, goal, from, course, way, turn } = this;
    const { free, nose, sling, star, soft, through } = TUNING;
    this.sinceSwing = this.isSwinging ? 0 : this.sinceSwing + dt;
    const isRound = this.sinceSwing < sling.after;
    // The gravity drive has no nose to look along.
    const onNose = this.view === 'free' && this.freeLooks === 'nose' && !pose.gravity;
    const swing = onNose ? (isRound ? sling : nose).swing : TUNING.swing;
    // A slow ship is about to turn round, so the view turns with its nose.
    const speed = pose.velocity.length();
    const share = Math.min(1, Math.max(0, (speed - free.nose) / (free.course - free.nose)));
    way.copy(pose.nose);
    if (share > 0 && !onNose) toward(way, goal.copy(pose.velocity).normalize(), share, top);
    const follow = followSeconds(this.values);
    const onSling = Math.min(follow, this.values.swingSeconds);
    const keepsUp = isRound ? onSling : follow;
    const seconds = this.hasStar ? star.seconds : onNose ? keepsUp : free.seconds;
    toward(course, way, this.started ? approach(1 / seconds, dt) : 1, top);
    goal.copy(course);
    if (this.hasStar && this.floor) {
      way.copy(this.floor.middle).sub(pose.position);
      const half = Math.asin(Math.min(1, this.floor.radius / way.length()));
      const angle = goal.angleTo(way.normalize());
      const down = clamp(Math.max(0, angle - half - star.edge), star.most);
      if (down > 0) toward(goal, way, down / angle, top);
    }
    if (this.view === 'ring') {
      // Close to a ring its middle is no place to look at: the view goes through it, along the course.
      way.copy(target).sub(pose.position);
      const [near, far] = through as [number, number];
      const atRing = this.isWatching
        ? 1
        : Math.min(1, Math.max(0, (way.length() - near) / (far - near)));
      if (atRing > 0) toward(goal, way.normalize(), smooth(atRing), top);
    }

    if (!this.started) {
      this.started = true;
      sight.copy(goal);
      this.lastNose.copy(pose.nose);
      this.lastRoof.copy(pose.up);
      // Square to the sight and as near what it follows as can be.
      const follows = this.upOf(pose, pose.up);
      top.copy(follows).addScaledVector(sight, -follows.dot(sight));
      if (top.length() < TUNING.roof.least) top.crossVectors(pose.nose, sight).cross(sight);
      if (top.length() < 1e-3) top.set(0, 1, 0).addScaledVector(sight, -sight.y);
      top.normalize();
      return;
    }
    way.copy(sight);
    if (this.turned < 1) {
      this.turned = Math.min(1, this.turned + (dt * this.values.transitionSpeed) / this.seconds);
      sight.copy(from);
      toward(sight, goal, smooth(this.turned), top);
      this.rate = 0;
    } else {
      const left = sight.angleTo(goal);
      this.rate = Math.min(swing, this.rate + soft * dt, Math.sqrt(2 * soft * left));
      if (left > 1e-6) toward(sight, goal, Math.min(1, (this.rate * dt) / left), top);
    }
    // What turned the sight turns the up too, so the picture never twists on its own.
    top.applyQuaternion(turn.setFromUnitVectors(way, sight));
    top.addScaledVector(sight, -top.dot(sight)).normalize();
  }

  /**
   * What the up of this camera follows, in world axes. The galaxy's disc has two faces, and the one nearer to `near`
   * counts: a loop over the top goes on upside down instead of rolling the view half round.
   */
  private upOf(pose: FlightPose, near: Vector3): Vector3 {
    if (this.roof[this.view] !== 'galaxy') return pose.up;
    face.copy(TUNING.galaxy.axis);
    return near.dot(face) < 0 ? face.negate() : face;
  }

  /** Lets the view's up settle on what it follows. */
  private settleUp(pose: FlightPose, dt: number): void {
    const { sight, top, lastNose, lastRoof } = this;
    const { roof, swing, galaxy } = TUNING;
    if (dt <= 0) return;
    const turning = Math.max(pose.nose.angleTo(lastNose), pose.up.angleTo(lastRoof)) / dt;
    lastNose.copy(pose.nose);
    lastRoof.copy(pose.up);
    const isBusy = turning > roof.steady;
    this.steady +=
      ((isBusy ? 0 : 1) - this.steady) * approach(isBusy ? roof.busyRate : roof.steadyRate, dt);
    const rule = this.roof[this.view];
    if (rule === 'never') return;
    if (rule === 'galaxy' && this.settleOnFloor(pose, dt)) return;
    const follows = this.upOf(pose, top);
    flat.copy(follows).addScaledVector(sight, -follows.dot(sight));
    if (flat.length() < roof.least) return;
    flat.normalize();
    const angle = Math.atan2(axis.crossVectors(top, flat).dot(sight), top.dot(flat));
    let share = approach(roof.settle, dt) * this.steady;
    let most = swing * this.steady * dt;
    if (rule === 'galaxy') {
      // The ship may roll as it likes: the horizon has nothing to do with it.
      share = approach(galaxy.settle, dt);
      most = swing * dt;
    } else if (rule === 'always') {
      // Bolted, but on a change of camera it gets there with the swing and not in one jump.
      share = this.turned < 1 ? smooth(this.turned) : 1;
      most = Math.PI;
    }
    top.applyAxisAngle(sight, clamp(angle * share, most)).normalize();
  }

  /** Turns the up toward "away from the world", and later back to the galaxy. False where there is no such world. */
  private settleOnFloor(pose: FlightPose, dt: number): boolean {
    const { floor, gravity, top, sight } = this;
    const share = floor ? floorShare(floor.width) : 0;
    if (share > 0) this.isGrounded = true;
    if (!this.isGrounded) return false;
    if (floor) away.copy(pose.position).sub(floor.middle).normalize();
    gravity.up.copy(top);
    // A flight that begins over a floor begins level with it.
    for (let i = this.isNew ? TUNING.floor.first : 0; i > 0; i--)
      gravity.update(sight, away, floor?.width ?? 0, 0.1, floor?.haste);
    const left = gravity.update(sight, away, floor?.width ?? 0, dt, floor?.haste);
    top.copy(gravity.up);
    if (share === 0 && left < TUNING.floor.level) {
      this.isGrounded = false;
      gravity.reset();
    }
    return true;
  }

  /** How much further down the camera looks at the world below it, rad: none while the world is not below. */
  private floorDown(ship: Vector3): number {
    if (!this.floor || !this.isGrounded) return 0;
    away.copy(ship).sub(this.floor.middle).normalize();
    return TUNING.floor.down * floorShare(this.floor.width) * Math.max(0, away.dot(this.up));
  }

  /** Shortens the camera's arm where it would end inside the world. The ship itself is always outside. */
  private keepOff({ middle, radius }: Floor, ship: Vector3): void {
    const { position } = this.camera;
    const least = radius + TUNING.floor.clear;
    if (position.distanceTo(middle) >= least) return;
    // |out + k arm| = least, for k from 0 at the ship to 1 at the end of the arm.
    away.copy(ship).sub(middle);
    axis.copy(position).sub(ship);
    const a = axis.lengthSq();
    const b = away.dot(axis);
    const c = away.lengthSq() - least * least;
    const k = c <= 0 ? 0 : (-b - Math.sqrt(Math.max(0, b * b - a * c))) / a;
    position.copy(ship).addScaledVector(axis, Math.min(1, Math.max(0, k)));
  }

  /** The view turns with the arm, so that the ship stays where it is in the picture. */
  private comeOut(keepOut: (place: Vector3) => void, ship: Vector3): void {
    const { arm, arm2, camera, ahead, right, up, turn } = this;
    arm.copy(camera.position).sub(ship);
    keepOut(camera.position);
    arm2.copy(camera.position).sub(ship);
    if (arm2.distanceToSquared(arm) < 1e-9) return;
    turn.setFromUnitVectors(arm.normalize(), arm2.normalize());
    for (const axis of [ahead, right, up]) axis.applyQuaternion(turn);
  }

  /** The right stick: sideways looks left and right, back looks behind, forward tilts the view up. */
  private swivel(dt: number): void {
    const { look } = this;
    const { perPoint, settle } = TUNING.look;
    const { yaw, pitch } =
      this.lookStays && !this.isWatching ? this.moveLook(dt) : this.stickLook();
    const most = this.values.swivelSpeed * perPoint * dt;
    const k = approach(settle, dt);
    look.yaw = look.yaw + clamp((yaw - look.yaw) * k, most);
    look.pitch += clamp((pitch - look.pitch) * k, most);
  }
  /** Where the look is after the stick has moved it for so long, rad. */
  private moveLook(dt: number): { yaw: number; pitch: number } {
    const { stick, kept, look } = this;
    const { stays } = TUNING;
    kept.yaw += stick.x * stays.yaw * dt;
    kept.pitch = clamp(kept.pitch + stick.y * stays.pitch * dt, stays.most);
    // Once all the way round it is where it was, and the way back is the short one.
    const turns = 2 * Math.PI * Math.round(kept.yaw / (2 * Math.PI));
    kept.yaw -= turns;
    look.yaw -= turns;
    return kept;
  }
  /** Where the stick asks to look, rad. */
  private stickLook(): { yaw: number; pitch: number } {
    const { stick, look } = this;
    let yaw = (stick.x * Math.PI) / 2;
    if (stick.y < 0) {
      // Straight back is behind on either side, so it goes on the way it is already turned.
      const side = Math.abs(stick.x) > 0.2 ? Math.sign(stick.x) : look.yaw < 0 ? -1 : 1;
      const reach = Math.min(1, Math.hypot(stick.x, stick.y));
      yaw = side * reach * Math.atan2(Math.abs(stick.x), stick.y);
    }
    return { yaw, pitch: Math.max(0, stick.y) * TUNING.look.up };
  }
}
