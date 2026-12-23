import { OrthographicCamera } from 'three';
import { C_SU } from '@/contracts';
import { clamp } from '@/core/dmath';
import { Spring } from '@/render/transit/camera';

const TUNING = {
  /** The held ring as a share of the picture's height: at most, and at least, to fit the rings to go to. */
  circle: 0.42,
  circleLeast: 0.25,
  /** Most of the picture's width that circle may take, for tall screens. */
  circleWidth: 0.7,
  /** View heights in su while flying free. */
  free: { least: 120, most: 240 },
  /** Space around the ship and the next ring while flying to it, su. */
  room: 16,
  /** Shares of the height that the readout covers at the top, and an edge kept clear at the bottom. */
  top: 0.2,
  bottom: 0.06,
  /** Room around the held ring, as a multiple of its radius. */
  margin: 1.15,
  /** Space around the whole stage, as a multiple of its radius. */
  border: 1.02,
  /** Shares of the height kept clear around it, for the readout and the words under it. */
  stage: { top: 0.035, bottom: 0.1 },
  /** Look-ahead in free flight as a share of the height. */
  ahead: 0.2,
  /** Seconds in which the picture settles after a grab, a release or a look around. */
  zoomIn: 0.3,
  zoomOut: 0.3,
  move: 0.3,
  /** The jolt of a release, in log height per second, and the shake in shares of the view height. */
  punch: 1.5,
  shake: 0.016,
  shakeDecay: 2.6,
  shakeRates: [71, 113, 89, 131] as const,
  maxDt: 0.1,
  z: 600,
  far: 1400,
};

/** Critically damped, like `Spring`, but faster on the way in than on the way out. */
class Zoom {
  value = 0;
  velocity = 0;
  snap(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
  step(target: number, dt: number, seconds: number): number {
    const k = 2 / seconds;
    const x = this.value - target;
    const c = this.velocity + k * x;
    const decay = Math.exp(-k * dt);
    this.value = target + (x + c * dt) * decay;
    this.velocity = (c - k * (x + c * dt)) * decay;
    return this.value;
  }
}

export interface Ring {
  x: number;
  y: number;
  ring: number;
}
/** What the camera keeps in sight. Velocities in beta units. */
export interface Subject {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The held body and its ring. */
  held: (Ring & { vx: number; vy: number; id: number }) | null;
  next: Ring | null;
  /** Rings that a release from the held body can lead to. Looked at once, at the grab. */
  ways: readonly Ring[];
  /** Radius of the whole stage while it is on show, or 0. */
  overview: number;
}
export interface Framing {
  height: number;
  /** Centre of the picture, relative to the held body or the ship. */
  x: number;
  y: number;
}

/**
 * The picture of a hold: the held ring, and as many of the rings a release can lead to as fit. Chosen at the grab
 * and kept until the release.
 */
export function frameHold(ring: number, ways: readonly Ring[], aspect: number): Framing {
  const { top, bottom, circle, circleLeast, circleWidth } = TUNING;
  const open = 1 - top - bottom;
  const keep = ring * TUNING.margin;
  const least = (2 * ring) / Math.min(circle, circleWidth * aspect);
  const most = Math.max(least, (2 * ring) / Math.min(circleLeast, circleWidth * aspect));
  const lift = (height: number) => ((top - bottom) / 2) * height;
  for (let n = ways.length; n >= 0; n--) {
    const all = [{ x: 0, y: 0, ring: keep }, ...ways.slice(0, n)];
    const x0 = Math.min(...all.map((r) => r.x - r.ring));
    const x1 = Math.max(...all.map((r) => r.x + r.ring));
    const y0 = Math.min(...all.map((r) => r.y - r.ring));
    const y1 = Math.max(...all.map((r) => r.y + r.ring));
    const height = Math.max(least, (x1 - x0) / aspect, (y1 - y0) / open);
    if (height <= most) return { height, x: (x0 + x1) / 2, y: (y0 + y1) / 2 + lift(height) };
    if (n > 1) continue;
    // Not even one fits whole: lean its way as far as the held ring allows.
    const roomX = Math.max(0, 0.5 * most * aspect - keep);
    const roomY = Math.max(0, 0.5 * open * most - keep);
    return {
      height: most,
      x: clamp((x0 + x1) / 2, -roomX, roomX),
      y: clamp((y0 + y1) / 2, -roomY, roomY) + lift(most),
    };
  }
  return { height: least, x: 0, y: lift(least) };
}

/** Wide enough for the ship and the ring it flies to, no wider than `free.most`. */
export function frameFlight(s: Subject, aspect: number): Framing {
  const { free, room, top, bottom, ahead } = TUNING;
  const speed = Math.hypot(s.vx, s.vy);
  const ux = speed > 0 ? s.vx / speed : 0;
  const uy = speed > 0 ? s.vy / speed : 1;
  const open = 1 - top - bottom;
  if (!s.next)
    return { height: free.least, x: ux * ahead * free.least, y: uy * ahead * free.least };
  const { ring } = s.next;
  const dx = s.next.x - s.x;
  const dy = s.next.y - s.y;
  const x0 = Math.min(-room, dx - ring);
  const x1 = Math.max(room, dx + ring);
  const y0 = Math.min(-room, dy - ring);
  const y1 = Math.max(room, dy + ring);
  const height = clamp(Math.max((x1 - x0) / aspect, (y1 - y0) / open), free.least, free.most);
  // Where both do not fit, the ship stays in the picture and the ring shows as much as it can.
  const halfX = 0.5 * height * aspect - room;
  return {
    height,
    x: clamp((x0 + x1) / 2, -halfX, halfX),
    y: clamp(
      (y0 + y1) / 2 + ((top - bottom) / 2) * height,
      room - (0.5 - top) * height,
      (0.5 - bottom) * height - room,
    ),
  };
}

/** The whole stage, relative to the held body or the ship. */
export function frameAll(s: Subject, aspect: number): Framing {
  const { border } = TUNING;
  const { top, bottom } = TUNING.stage;
  const height = 2 * s.overview * border * Math.max(1 / (1 - top - bottom), 1 / aspect);
  const from = s.held ?? s;
  return { height, x: -from.x, y: -from.y + ((top - bottom) / 2) * height };
}

/**
 * Follows the held body, or the ship in free flight. Every change of the two starts from where the picture
 * already is and how fast it moves, so nothing ever jumps.
 */
export class SlingCamera {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, TUNING.far);
  viewHeight = TUNING.free.least;
  private aspect = 16 / 9;
  private readonly offX = new Spring(TUNING.move);
  private readonly offY = new Spring(TUNING.move);
  private readonly zoom = new Zoom();
  private anchor = { id: -1, x: 0, y: 0, vx: 0, vy: 0 };
  /** The hold being framed, as it was at the grab: places are relative to the held body. */
  private grab: { id: number; ring: number; ways: Ring[] } | null = null;
  private fresh = true;
  private trauma = 0;

  constructor() {
    this.camera.position.z = TUNING.z;
  }
  /** The next update jumps straight to its target. */
  reset(): void {
    this.fresh = true;
    this.grab = null;
    this.trauma = 0;
  }
  resize(aspect: number): void {
    this.aspect = Math.max(aspect, 0.1);
    this.project();
  }
  /** Throws the picture back as the ship is let go. */
  punch(strength: number): void {
    this.zoom.velocity += TUNING.punch * strength;
  }
  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** `dt` is wall time, `flown` the system time that passed in it: what moves with the bodies follows that. */
  update(s: Subject, dt: number, flown: number, time: number, shake: number): void {
    const step = Math.min(dt, TUNING.maxDt);
    const { held } = s;
    if (!held) this.grab = null;
    else if (this.grab?.id !== held.id) {
      const ways = s.ways.map((r) => ({ x: r.x - held.x, y: r.y - held.y, ring: r.ring }));
      this.grab = { id: held.id, ring: held.ring, ways };
    }
    const goal =
      s.overview > 0
        ? frameAll(s, this.aspect)
        : this.grab
          ? frameHold(this.grab.ring, this.grab.ways, this.aspect)
          : frameFlight(s, this.aspect);
    const src = held ?? s;
    const id = held?.id ?? -1;
    const target = Math.log(goal.height);
    const a = this.anchor;
    if (this.fresh) {
      this.zoom.snap(target);
      this.offX.snap(goal.x);
      this.offY.snap(goal.y);
      this.fresh = false;
    } else if (id !== a.id) {
      this.offX.value += a.x - (src.x - src.vx * C_SU * flown);
      this.offY.value += a.y - (src.y - src.vy * C_SU * flown);
      const pace = step > 0 ? (C_SU * flown) / step : 0;
      this.offX.velocity += (a.vx - src.vx) * pace;
      this.offY.velocity += (a.vy - src.vy) * pace;
    }
    this.viewHeight = Math.exp(
      this.zoom.step(target, step, target < this.zoom.value ? TUNING.zoomIn : TUNING.zoomOut),
    );
    this.anchor = { id, x: src.x, y: src.y, vx: src.vx, vy: src.vy };
    let x = src.x + this.offX.step(goal.x, step);
    let y = src.y + this.offY.step(goal.y, step);
    this.trauma = Math.max(0, this.trauma - TUNING.shakeDecay * step * Math.max(this.trauma, 0.25));
    const kick = this.trauma ** 2 * shake * TUNING.shake * this.viewHeight;
    if (kick > 0) {
      const [p, q, r, u] = TUNING.shakeRates;
      x += kick * (Math.sin(time * p) + Math.sin(time * q + 1));
      y += kick * (Math.sin(time * r + 2) + Math.sin(time * u + 3));
    }
    this.camera.position.set(x, y, TUNING.z);
    this.project();
  }

  private project(): void {
    const c = this.camera;
    c.top = this.viewHeight / 2;
    c.bottom = -c.top;
    c.right = c.top * this.aspect;
    c.left = -c.right;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
}
