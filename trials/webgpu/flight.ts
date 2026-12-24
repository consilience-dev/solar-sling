import type { Ground } from '@/sim/ground';
import { groundAt, highOver, PLACE, SOUTH, UP, type Vec } from './place';

/** The ship's way: a round trip that flies itself, or a hand on the keys. In the frame of the place, m and s. */
const TUNING = {
  /** Its lowest height over the ground, m. */
  floor: 7,
  /** Seconds of the round, and how far ahead the nose looks along the way. */
  ahead: 1.1,
  look: 0.35,
  bank: 1.1,
  hand: { turn: 1.1, climb: 0.9, push: 1.6, least: 0, slow: 45, fast: 160, perHeight: 0.55 },
  camera: { back: 21, up: 6.2, aim: 3.2, lag: 3.4, over: 1.25, orbit: [700, 14_000] as const },
};

/** [seconds, m east, m south, m over the ground]. The round starts again where it ends. */
const ROUND: readonly (readonly [number, number, number, number])[] = [
  [0, 1700, -1020, 70],
  [7, 1140, -640, 24],
  [14, 760, -400, 14],
  [22, 330, -110, 13],
  [29, -60, 170, 14],
  [36, -480, 420, 18],
  [44, -1100, 900, 45],
  [54, -2900, 2600, 160],
  [66, -6200, 6100, 700],
  [78, -9300, 11500, 2300],
  [90, -12500, 19500, 6500],
  [102, -25000, 30000, 22000],
  [116, -90000, 24000, 105000],
  [132, -330000, -40000, 400000],
  [150, -480000, 60000, 600000],
  [164, -270000, 70000, 300000],
  [176, -90000, 20000, 80000],
  [188, -20000, -5000, 14000],
  [200, 6500, -5500, 1500],
  [210, 1700, -1020, 70],
];
export const ROUND_SECONDS = ROUND.at(-1)![0];

const { radius } = PLACE;
/** The planet's axis, to the north. */
const AXIS: Readonly<Vec> = [0, UP[1], SOUTH[1]];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const norm = (v: Vec): Vec => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Readonly<Vec>, b: Readonly<Vec>): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** Straight up at a place of the frame. */
export const upAt = (p: Readonly<Vec>): Vec => norm([p[0], p[1] + radius, p[2]]);

/** A value of the round, by a cubic that never overshoots. */
function along(t: number, k: 1 | 2 | 3): number {
  let i = 1;
  while (i < ROUND.length - 1 && ROUND[i]![0] < t) i++;
  const value = (n: number) => {
    const row = ROUND[Math.max(0, Math.min(ROUND.length - 1, n))]!;
    return k === 3 ? Math.log(row[3]) : row[k];
  };
  const time = (n: number) => {
    const last = ROUND.length - 1;
    return n < 0
      ? ROUND[last - 1]![0] - ROUND[last]![0]
      : n > last
        ? ROUND[last]![0] + 10
        : ROUND[n]![0];
  };
  const [a, b] = [i - 1, i];
  const h = time(b) - time(a);
  const slope = (n: number) => {
    const before = n === 0 ? ROUND.length - 2 : n - 1;
    const after = n === ROUND.length - 1 ? 1 : n + 1;
    const left = (value(n) - value(before)) / (n === 0 ? 10 : time(n) - time(before));
    const right = (value(after) - value(n)) / (n === ROUND.length - 1 ? 10 : time(after) - time(n));
    if (left * right <= 0) return 0;
    return (2 * left * right) / (left + right);
  };
  const u = Math.max(0, Math.min(1, (t - time(a)) / h));
  const [u2, u3] = [u * u, u * u * u];
  return (
    (2 * u3 - 3 * u2 + 1) * value(a) +
    (u3 - 2 * u2 + u) * h * slope(a) +
    (3 * u2 - 2 * u3) * value(b) +
    (u3 - u2) * h * slope(b)
  );
}

export interface Hand {
  turn: number;
  climb: number;
  push: number;
}

export class Flight {
  readonly at: Vec = [0, 0, 0];
  readonly speed: Vec = [0, 0, 0];
  /** The ship's axes: right, up and back. */
  right: Vec = [1, 0, 0];
  up: Vec = [0, 1, 0];
  back: Vec = [0, 0, 1];
  readonly eye: Vec = [0, 0, 0];
  readonly look: { right: Vec; up: Vec; back: Vec } = {
    ...{ right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1] },
  };
  /** Over the ground below, m, and over the planet's radius. */
  high = 0;
  /** Seconds into the round. */
  time = 0;
  isByHand = false;
  /** 0 to 1. */
  thrust = 0.5;
  private readonly hand = { heading: 0, pitch: 0, roll: 0, speed: 0 };
  private camera: Vec | null = null;
  /** For checks: the eye stands at m east, m south, m over the ground, and looks so many degrees round and up. */
  stand: number[] | null = null;

  constructor(private readonly ground: Ground) {}

  /** The place on the round at a time. The ground under it is seen wide, so that no stone makes the ship jump. */
  private onRound(time: number): Vec {
    const t = ((time % ROUND_SECONDS) + ROUND_SECONDS) % ROUND_SECONDS;
    const [x, z, over] = [along(t, 1), along(t, 2), Math.exp(along(t, 3))];
    const cell = Math.max(24, Math.min(3000, over * 0.5));
    let y = 0;
    let weight = 0;
    // The mean of a few places along the way.
    for (const d of [-0.8, 0, 0.8, 1.6]) {
      const s = (((t + d) % ROUND_SECONDS) + ROUND_SECONDS) % ROUND_SECONDS;
      const w = d === 0 ? 2 : 1;
      y += w * groundAt(this.ground, along(s, 1), along(s, 2), cell).y;
      weight += w;
    }
    const own = groundAt(this.ground, x, z, 4).y;
    return [x, Math.max(y / weight + over, own + TUNING.floor), z];
  }

  setRound(time: number): void {
    this.isByHand = false;
    this.camera = null;
    this.time = time;
    this.step(0, null);
  }

  step(dt: number, hand: Hand | null): void {
    if (hand && !this.isByHand && (hand.turn || hand.climb || hand.push)) this.takeOver();
    if (this.isByHand) this.byHand(dt, hand ?? { turn: 0, climb: 0, push: 0 });
    else this.byItself(dt);
    this.high = highOver(this.ground, this.at, 4);
    this.follow(dt);
  }

  private byItself(dt: number): void {
    this.time = (this.time + dt) % ROUND_SECONDS;
    const h = 0.25;
    const here = this.onRound(this.time);
    const before = this.onRound(this.time - h);
    const after = this.onRound(this.time + h);
    const far = this.onRound(this.time + TUNING.ahead);
    const farther = this.onRound(this.time + 2 * TUNING.ahead);
    for (let i = 0; i < 3; i++) {
      this.at[i] = here[i]!;
      this.speed[i] = (after[i]! - before[i]!) / (2 * h);
    }
    const to = norm([0, 1, 2].map((i) => far[i]! - here[i]!) as Vec);
    const next = norm([0, 1, 2].map((i) => farther[i]! - far[i]!) as Vec);
    const up = upAt(here);
    // It leans into its turns.
    const side = norm(cross(to, up));
    const bend =
      (next[0] - to[0]) * side[0] + (next[1] - to[1]) * side[1] + (next[2] - to[2]) * side[2];
    const fast = Math.hypot(...this.speed);
    const lean = Math.max(-0.75, Math.min(0.75, bend * TUNING.bank * Math.min(1, 900 / fast)));
    this.pose(to, up, lean);
    this.thrust =
      0.35 + 0.65 * Math.min(1, Math.max(0, to[0] * up[0] + to[1] * up[1] + to[2] * up[2]) * 2);
  }

  private pose(to: Vec, up: Vec, lean: number): void {
    const side = norm(cross(to, up));
    const top = cross(side, to);
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    this.back = [-to[0], -to[1], -to[2]];
    this.up = norm([0, 1, 2].map((i) => top[i]! * c + side[i]! * s) as Vec);
    this.right = cross(this.up, this.back);
  }

  private takeOver(): void {
    this.isByHand = true;
    const to = norm([...this.speed]);
    const { hand } = this;
    hand.heading = Math.atan2(to[0], -to[2]);
    hand.pitch = Math.asin(Math.max(-0.9, Math.min(0.9, to[1])));
    hand.speed = Math.hypot(...this.speed);
    hand.roll = 0;
  }

  private byHand(dt: number, { turn, climb, push }: Hand): void {
    const t = TUNING.hand;
    const { hand } = this;
    hand.roll += (turn * 0.65 - hand.roll) * Math.min(1, 4 * dt);
    hand.heading += hand.roll * t.turn * 1.5 * dt;
    hand.pitch = Math.max(-1.3, Math.min(1.45, hand.pitch + climb * t.climb * dt));
    const most =
      (push < 0 ? 0 : push > 0 ? t.fast : t.slow) +
      Math.max(0, this.high - 30) * t.perHeight * (push < 0 ? 0 : 1);
    hand.speed += (most - hand.speed) * Math.min(1, t.push * dt);
    const up = upAt(this.at);
    const lean = AXIS[1] * up[1] + AXIS[2] * up[2];
    const north = norm([-up[0] * lean, AXIS[1] - up[1] * lean, AXIS[2] - up[2] * lean]);
    const east = cross(north, up);
    const level = [0, 1, 2].map(
      (i) => east[i]! * Math.sin(hand.heading) + north[i]! * Math.cos(hand.heading),
    ) as Vec;
    const to = norm(
      [0, 1, 2].map((i) => level[i]! * Math.cos(hand.pitch) + up[i]! * Math.sin(hand.pitch)) as Vec,
    );
    for (let i = 0; i < 3; i++) {
      this.speed[i] = to[i]! * hand.speed;
      this.at[i]! += this.speed[i]! * dt;
    }
    const under = TUNING.floor - highOver(this.ground, this.at, 4);
    if (under > 0) {
      for (let i = 0; i < 3; i++) this.at[i]! += up[i]! * under;
      hand.pitch = Math.max(hand.pitch, 0.04);
    }
    this.pose(to, up, hand.roll);
    this.thrust = mix(this.thrust, push > 0 ? 1 : push < 0 ? 0.05 : 0.45, Math.min(1, 4 * dt));
  }

  /** The camera behind the ship. It comes round a little late. */
  private follow(dt: number): void {
    if (this.stand) {
      const [x, z, over, turn, tilt] = this.stand as [number, number, number, number, number];
      const [a, b] = [(turn * Math.PI) / 180, (tilt * Math.PI) / 180];
      [this.eye[0], this.eye[1], this.eye[2]] = [x, groundAt(this.ground, x, z).y + over, z];
      this.look.back = [-Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)];
      this.look.right = norm(cross([0, 1, 0], this.look.back));
      this.look.up = cross(this.look.back, this.look.right);
      return;
    }
    const { back, up: rise, aim, lag } = TUNING.camera;
    const up = upAt(this.at);
    if (!this.camera || dt === 0) this.camera = [...this.back];
    const k = 1 - Math.exp(-lag * dt);
    this.camera = norm([0, 1, 2].map((i) => mix(this.camera![i]!, this.back[i]!, k)) as Vec);
    // High up it looks down past the ship, so that the planet is in the picture.
    const [low, top] = TUNING.camera.orbit;
    const t = Math.max(
      0,
      Math.min(1, Math.log(Math.max(1, this.high) / low) / Math.log(top / low)),
    );
    const over = TUNING.camera.over * t * t * (3 - 2 * t);
    const from = norm([0, 1, 2].map((i) => this.camera![i]! + up[i]! * over) as Vec);
    for (let i = 0; i < 3; i++) this.eye[i] = this.at[i]! + from[i]! * back + up[i]! * rise;
    const under = 2.2 - highOver(this.ground, this.eye, 2);
    if (under > 0) for (let i = 0; i < 3; i++) this.eye[i]! += up[i]! * under;
    const to = norm([0, 1, 2].map((i) => this.eye[i]! - this.at[i]! - up[i]! * aim) as Vec);
    this.look.back = to;
    this.look.right = norm(cross(up, to));
    this.look.up = cross(to, this.look.right);
  }
}
