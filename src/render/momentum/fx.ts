import { Color, Vector3 } from 'three';
import { makeRng } from '@/core/prng';
import type { momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import { Spark, type Sparks } from '../cruise/sparks';
import { BOOST, GATE } from './hud';
import { pointOn, SHIP_POINTS } from './points';
import type { FlightPose } from './pose';

type FlightEvent = momentum.FlightEvent;
type FlightLeg = momentum.FlightLeg;
type FlightState = momentum.FlightState;

/** Where the engine's fire leaves the ship, cu ahead of its middle. */
const MOUTH = SHIP_POINTS.engine[2];

const TUNING = {
  capacity: 220,
  /** Fire from the engines, opposite the nose. */
  plume: { length: 5.5, width: 0.2, gain: 2.2, rate: 12, tail: 2.6, side: 1.1 },
  /** Exhaust stays in space, so it shows how the push bends the path. */
  exhaust: { perSecond: 24, speed: 70, spread: 7, life: 0.6, size: 0.3, grow: 0.7 },
  /** A boost is one hard shove: a short, long and bright flame in the colour of its orbs. */
  shove: { seconds: 0.35, length: 8, width: 0.4, gain: 4, sparks: 34, speed: 34, life: 0.45 },
  /**
   * A dodge fires all the jets of the side that the ship leaves in one bright burst: `fan` of them, spread so far, and
   * a flash at their root. A pale line stays for `mark` seconds between the ship and where it would be without it.
   */
  dodge: {
    ...{ seconds: 0.2, length: 10, width: 0.2, gain: 3.4 },
    ...{ fan: 5, spread: 0.7, apart: 1.6, flash: 2.6 },
    ...{ sparks: 36, speed: 95, cone: 0.35, life: 0.35, size: 0.3 },
    mark: { seconds: 0.5, width: 0.5, gain: 1.6 },
  },
  /** The reverse thruster: two flames as blue as the engine's and smaller, forward from the nose, turned out so far that the pilot sees them past the hull. */
  reverse: { length: 5.8, width: 0.13, gain: 0.95, out: 0.9, rate: 14, glow: 0.7 },
  wisp: { look: 1800, size: 9, gain: 1.5 },
  /** The engine glows even when idle, so that front and back differ. */
  engine: { size: 1.7, idle: 0.35, full: 1.6 },
  orb: { look: 2200, size: 10 },
  /** Things to collect fade out this close to the ship, cu. */
  touch: 14,
  /**
   * The stream that carries ship, rocks and rings between the stars rushes by like the banks of a river:
   * faint and far out, so that nobody takes it for the ship's own motion. `speed`: cu/s at light speed.
   */
  wind: {
    ...{ count: 60, near: 300, far: 620, span: 1800, back: 700 },
    ...{ speed: 1500, length: 0.05, gain: 0.45, width: 0.5 },
  },
  hit: { sparks: 40, speed: 60, life: 0.8 },
  pop: { sparks: 12, speed: 20, life: 0.4 },
  /** What a star near by blows off a hot ship, from this heat on, and the glow of the air round it. */
  heat: {
    from: 0.35,
    perSecond: 90,
    speed: 60,
    spread: 9,
    life: 0.55,
    size: 0.7,
    glow: 9,
    gain: 0.35,
  },
  /** The ship burns up: it keeps this share of its way, and leaves sparks and a flash that grows. */
  burnUp: {
    keeps: 0.1,
    sparks: 130,
    speed: 70,
    life: 1.6,
    size: 0.9,
    flash: [5, 15, 2.4, 0.6] as const,
  },
};
const FIRE = new Color(0.45, 0.75, 1);
const CORE = new Color(1, 0.95, 0.8);
/** Deeper than the engine's, because a flame this thin would look white. */
const JET = new Color(0.14, 0.42, 1);
const EMBER = new Color(1, 0.45, 0.14);
const AIR = new Color(0.62, 0.86, 1);

/** Along the leg, in world axes. */
const STREAM = new Vector3(0, 0, -1);

interface Bit {
  kind: number;
  p: Vector3;
  v: Vector3;
  color: Color;
  gain: number;
  size: number;
  grow: number;
  age: number;
  life: number;
}

export class FlightFx {
  private bits: Bit[] = [];
  private burn = 0;
  private shove = 0;
  private readonly shoveAlong = new Vector3();
  /** How hot the ship is, 0 to 1, and the unit vector out of the star. */
  heat = 0;
  readonly fromStar = new Vector3();
  private embers = 0;
  /** A hull with engines of its own look draws their fire itself. The gravity drive pushes any way, so its fire stays here. */
  hasFire = true;
  private jet = 0;
  private readonly jetAlong = new Vector3();
  /** Where the ship would be if it had not dodged, and how it flew before. */
  private mark = 0;
  private readonly unmoved = new Vector3();
  private readonly before = new Vector3();
  private readonly lastWay = new Vector3();
  private back = 0;
  private readonly way = new Vector3();
  private owed = 0;
  private travelled = 0;
  private readonly rng;
  private readonly wind: Array<{ angle: number; radius: number; phase: number }> = [];
  private readonly side = new Vector3();
  private readonly lift = new Vector3();
  private readonly at = new Vector3();

  constructor(
    private readonly sparks: Sparks,
    seed: number,
  ) {
    this.rng = makeRng(seed).fork('proto-flight-fx');
    const { count, near, far } = TUNING.wind;
    for (let i = 0; i < count; i++)
      this.wind.push({
        angle: this.rng.range(0, 2 * Math.PI),
        radius: this.rng.range(near, far),
        phase: this.rng.float(),
      });
  }

  /** Puts out everything that still flies or burns. */
  clear(): void {
    this.bits.length = 0;
    this.burn = this.shove = this.jet = this.owed = this.mark = this.back = 0;
  }

  handle(events: readonly FlightEvent[], pose: FlightPose): void {
    for (const e of events) {
      switch (e.type) {
        case 'hit':
        case 'wreck':
          this.burst(pose.position, pose, EMBER, TUNING.hit);
          break;
        case 'orb':
          this.ring(pose, BOOST, 10, 0.35);
          this.burst(pose.position, pose, BOOST, TUNING.pop);
          break;
        case 'gate':
          this.ring(pose, GATE, 16, 0.5);
          this.burst(pose.position, pose, GATE, TUNING.pop);
          break;
        case 'wisp':
          this.ring(pose, GAME_COLORS.fuel, 1.5, 0.25);
          this.burst(pose.position, pose, GAME_COLORS.fuel, TUNING.pop);
          break;
        case 'boost':
          this.shove = 1;
          this.shoveAlong.set(e.x ?? 0, e.y ?? 0, -(e.z ?? 0));
          if (this.shoveAlong.lengthSq() === 0) this.shoveAlong.copy(pose.push);
          this.shoveAlong.normalize();
          this.ring(pose, BOOST, 9, 0.3);
          this.burst(pose.position, pose, BOOST, TUNING.shove);
          break;
        case 'dodge':
          this.jet = this.mark = 1;
          this.unmoved.copy(pose.position);
          this.before.copy(this.lastWay);
          this.jetAlong.set(e.x ?? 0, e.y ?? 1, -(e.z ?? 0)).normalize();
          this.thrown(pose);
          break;
        case 'break':
          this.burst(pose.position, pose, EMBER, TUNING.hit);
          break;
        case 'flipReset':
          this.ring(pose, CORE, 9, 0.35);
          this.burst(pose.position, pose, CORE, TUNING.pop);
          break;
        case 'arrive':
          this.ring(pose, GAME_COLORS.anchor, 26, 0.8);
          break;
      }
    }
  }

  draw(
    leg: FlightLeg,
    s: FlightState,
    pose: FlightPose,
    time: number,
    dt: number,
    rush: boolean,
  ): void {
    const { plume, exhaust, engine, orb } = TUNING;
    const { sparks, side, lift, at } = this;
    const { push: nose, position } = pose;
    side.crossVectors(nose, pose.up);
    if (side.lengthSq() < 0.01) side.crossVectors(nose, at.set(0, 0, 1));
    side.normalize();
    const isMine = this.hasFire || pose.gravity;
    if (!isMine) this.shove = 0;
    if (this.shove > 0) {
      const { length, width, gain, seconds } = TUNING.shove;
      const half = (length * this.shove) / 2;
      at.copy(position).addScaledVector(this.shoveAlong, -plume.tail - half);
      this.streak(at, this.shoveAlong, half, width * 2, BOOST, gain * 0.5 * this.shove);
      this.streak(at, this.shoveAlong, half, width, CORE, gain * this.shove);
      this.shove = Math.max(0, this.shove - dt / seconds);
    }
    if (this.jet > 0) this.jets(pose, dt);
    if (this.mark > 0) this.stepAside(position, dt);
    this.burning(pose, dt);
    this.lastWay.copy(pose.velocity);
    this.reverse(pose, s.reverse, time, dt);
    this.burn += ((s.thrusting && isMine ? 1 : 0) - this.burn) * (1 - Math.exp(-plume.rate * dt));
    if (this.burn > 0.02) {
      const flicker = 1 + 0.12 * Math.sin(time * 71) + 0.08 * Math.sin(time * 113);
      const half = (plume.length * this.burn * flicker) / 2;
      for (const k of [-1, 0, 1]) {
        const share = k === 0 ? 1 : 0.6;
        at.copy(position)
          .addScaledVector(side, k * plume.side)
          .addScaledVector(nose, MOUTH - half * share);
        const h = half * share;
        const color = k === 0 ? CORE : FIRE;
        const width = plume.width * share;
        this.streak(at, nose, h, width * 1.7, FIRE, plume.gain * 0.35 * this.burn);
        this.streak(at, nose, h, width, color, plume.gain * this.burn);
      }
    }
    if (s.thrusting && isMine) {
      this.owed += exhaust.perSecond * dt;
      for (; this.owed >= 1; this.owed--) this.puff(pose);
    }
    at.copy(position).addScaledVector(nose, MOUTH);
    const glow = engine.idle + (engine.full - engine.idle) * this.burn;
    if (isMine) sparks.add(Spark.Glow, at.x, at.y, at.z, engine.size, FIRE, glow);

    leg.wisps.forEach((o, i) => {
      const { look, size, gain } = TUNING.wisp;
      const away = position.distanceTo(at.set(o.x, o.y, -o.z));
      if (s.wispTaken[i] || away > look) return;
      const fade = Math.min(1, (look - away) / 500, away / TUNING.touch);
      const seed = (i * 0.37) % 1;
      sparks.add(Spark.Wisp, o.x, o.y, -o.z, size, GAME_COLORS.fuel, gain * fade, 0, seed);
    });

    leg.orbs.forEach((o, i) => {
      const away = position.distanceTo(at.set(o.x, o.y, -o.z));
      if (s.orbTaken[i] || away > orb.look) return;
      const { size } = orb;
      const fade = Math.min(1, (orb.look - away) / 500, away / TUNING.touch);
      sparks.add(Spark.Glow, o.x, o.y, -o.z, size * 1.8, BOOST, 0.9 * fade);
      sparks.add(Spark.Bloom, o.x, o.y, -o.z, size, BOOST, 1.6 * fade, 0, 0.3);
    });

    const speed = TUNING.wind.speed * Math.tanh(pose.w);
    this.travelled += speed * dt;
    const { wind } = TUNING;
    side.set(1, 0, 0);
    lift.set(0, 1, 0);
    for (const { angle, radius, phase } of rush ? this.wind : []) {
      const k = (((phase - this.travelled / wind.span) % 1) + 1) % 1;
      at.copy(position)
        .addScaledVector(side, Math.cos(angle) * radius)
        .addScaledVector(lift, Math.sin(angle) * radius)
        .addScaledVector(STREAM, k * wind.span - wind.back);
      const gain = wind.gain * Math.sin(k * Math.PI) * Math.tanh(pose.w);
      this.streak(at, STREAM, wind.length * speed, wind.width, AIR, gain);
    }

    this.bits = this.bits.filter((b) => {
      b.age += dt / b.life;
      return b.age < 1;
    });
    for (const b of this.bits) {
      if (b.kind === Spark.Ring) b.p.copy(position);
      else b.p.addScaledVector(b.v, dt);
      const size = b.size + b.grow * b.age * (2 - b.age);
      sparks.add(b.kind, b.p.x, b.p.y, b.p.z, size, b.color, b.gain * (1 - b.age), b.age);
    }
  }

  private burning(pose: FlightPose, dt: number): void {
    const { from, perSecond, speed, spread, life, size, glow, gain } = TUNING.heat;
    const share = Math.min(1, Math.max(0, (this.heat - from) / (1 - from)));
    if (share === 0) return;
    const { x, y, z } = pose.position;
    this.sparks.add(Spark.Glow, x, y, z, glow, EMBER, gain * share);
    this.embers += perSecond * share * dt;
    for (; this.embers >= 1; this.embers--)
      this.emit({
        kind: Spark.Glow,
        p: pose.position.clone().add(this.scatter(1)),
        v: pose.velocity.clone().addScaledVector(this.fromStar, speed).add(this.scatter(spread)),
        color: this.rng.float() < 0.3 ? CORE : EMBER,
        gain: 2.5,
        size,
        grow: 0,
        life: life * this.rng.range(0.5, 1),
      });
  }

  burnUp(pose: FlightPose): void {
    const { keeps, sparks, speed, life, size, flash } = TUNING.burnUp;
    const way = pose.velocity.clone().multiplyScalar(keeps);
    for (let i = 0; i < sparks; i++)
      this.emit({
        kind: Spark.Glow,
        p: pose.position.clone(),
        v: this.scatter(speed / 2).add(way),
        color: i % 4 === 0 ? CORE : EMBER,
        gain: 4,
        size: size * this.rng.range(0.4, 1),
        grow: 0,
        life: life * this.rng.range(0.4, 1),
      });
    const [from, grow, gain, seconds] = flash;
    for (const color of [EMBER, CORE])
      this.emit({
        ...{ kind: Spark.Glow, p: pose.position.clone(), v: way.clone(), color },
        ...{ gain, size: from, grow, life: seconds },
      });
  }

  /** The burst of the side's jets, at its brightest in the first frame. */
  private jets(pose: FlightPose, dt: number): void {
    const { length, width, gain, fan, spread, apart, flash, seconds } = TUNING.dodge;
    const { jet, jetAlong, at, way, lift } = this;
    const half = (length * (0.45 + 0.55 * jet)) / 2;
    // They stand in a row along the hull.
    lift.copy(pose.nose).addScaledVector(jetAlong, -pose.nose.dot(jetAlong));
    if (lift.lengthSq() < 0.01) lift.copy(pose.up);
    lift.normalize();
    for (let i = 0; i < fan; i++) {
      const k = (2 * i) / (fan - 1) - 1;
      const share = 1 - 0.45 * Math.abs(k);
      way
        .copy(jetAlong)
        .addScaledVector(lift, -k * spread)
        .normalize();
      at.copy(pose.position)
        .addScaledVector(lift, k * apart)
        .addScaledVector(way, -TUNING.plume.tail - half * share);
      this.streak(at, way, half * share, width * 2.2, AIR, gain * 0.3 * jet);
      this.streak(at, way, half * share, width * 0.8, CORE, gain * jet);
    }
    at.copy(pose.position).addScaledVector(jetAlong, -TUNING.plume.tail);
    this.sparks.add(Spark.Glow, at.x, at.y, at.z, flash, AIR, gain * 0.5 * jet);
    this.jet = Math.max(0, jet - dt / seconds);
  }

  /** A pale line from where the ship would be to where it is: the step that the dodge made. */
  private stepAside(ship: Vector3, dt: number): void {
    const { seconds, width, gain } = TUNING.dodge.mark;
    const { at, way, unmoved } = this;
    unmoved.addScaledVector(this.before, dt);
    way.copy(ship).sub(unmoved);
    const half = way.length() / 2;
    if (half > 0.5) {
      way.divideScalar(2 * half);
      at.copy(ship).addScaledVector(way, -half);
      this.streak(at, way, half, width * 2.4, AIR, gain * 0.35 * this.mark);
      this.streak(at, way, half, width * 0.7, CORE, gain * this.mark);
    }
    this.mark = Math.max(0, this.mark - dt / seconds);
  }

  private reverse(pose: FlightPose, wanted: number, time: number, dt: number): void {
    const { length, width, gain, out, rate, glow } = TUNING.reverse;
    this.back += (wanted - this.back) * (1 - Math.exp(-rate * dt));
    if (this.back < 0.02) return;
    const { at, way, side } = this;
    side.crossVectors(pose.nose, pose.up).normalize();
    const flicker = 1 + 0.12 * Math.sin(time * 83) + 0.08 * Math.sin(time * 127);
    const half = (length * (0.35 + 0.65 * this.back) * flicker) / 2;
    for (const k of [-1, 1]) {
      way
        .copy(pose.nose)
        .addScaledVector(side, k * out)
        .normalize();
      pointOn(pose, 'jet', at);
      if (k < 0) at.addScaledVector(side, -2 * SHIP_POINTS.jet[0]);
      this.sparks.add(Spark.Glow, at.x, at.y, at.z, glow, JET, gain * 0.5 * this.back);
      at.addScaledVector(way, half);
      this.streak(at, way, half, width * 2, JET, gain * 0.5 * this.back);
      this.streak(at, way, half, width, JET, gain * this.back);
    }
  }

  private streak(p: Vector3, along: Vector3, half: number, width: number, c: Color, gain: number) {
    const { x, y, z } = along;
    this.sparks.add(
      Spark.Streak,
      p.x,
      p.y,
      p.z,
      width,
      c,
      gain,
      0,
      0,
      x * half,
      y * half,
      z * half,
    );
  }

  private emit(b: Omit<Bit, 'age'>): void {
    if (this.bits.length < TUNING.capacity) this.bits.push({ ...b, age: 0 });
  }
  private scatter(size: number): Vector3 {
    const { rng } = this;
    return new Vector3(rng.normal(), rng.normal(), rng.normal()).multiplyScalar(size);
  }

  private puff(pose: FlightPose): void {
    const { exhaust, plume } = TUNING;
    this.emit({
      kind: Spark.Glow,
      p: pose.position.clone().addScaledVector(pose.push, MOUTH - plume.length * 0.6),
      v: pose.velocity
        .clone()
        .addScaledVector(pose.push, -exhaust.speed)
        .add(this.scatter(exhaust.spread)),
      color: FIRE,
      gain: 1.1,
      size: exhaust.size,
      grow: exhaust.grow,
      life: exhaust.life,
    });
  }

  /** Sparks out of the side opposite to a dodge. */
  private thrown(pose: FlightPose): void {
    const { sparks, speed, cone, life, size } = TUNING.dodge;
    for (let i = 0; i < sparks; i++) {
      const out = this.scatter(cone).sub(this.jetAlong).normalize();
      this.emit({
        kind: Spark.Glow,
        p: pose.position.clone().addScaledVector(this.jetAlong, -TUNING.plume.tail),
        v: pose.velocity.clone().addScaledVector(out, speed * this.rng.range(0.4, 1)),
        color: i % 3 === 0 ? CORE : AIR,
        gain: 4,
        size,
        grow: 0,
        life: life * this.rng.range(0.5, 1),
      });
    }
  }

  private burst(
    p: Vector3,
    pose: FlightPose,
    color: Color,
    t: { sparks: number; speed: number; life: number },
  ): void {
    for (let i = 0; i < t.sparks; i++)
      this.emit({
        kind: Spark.Glow,
        p: p.clone(),
        v: pose.velocity.clone().add(this.scatter(t.speed / 2)),
        color,
        gain: 3,
        size: 0.6,
        grow: 0,
        life: t.life * this.rng.range(0.5, 1),
      });
  }

  private ring(pose: FlightPose, color: Color, grow: number, life: number): void {
    this.emit({
      kind: Spark.Ring,
      p: pose.position.clone(),
      v: new Vector3(),
      color,
      gain: 1.4,
      size: 2.4,
      grow,
      life,
    });
  }
}
