import { Color, type PerspectiveCamera, Vector3 } from 'three';
import { momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import { Glyph, type Marks, RESOURCE_GLYPH } from '../cruise/marks';
import type { Labels } from './labels';
import type { FlightPose } from './pose';
import { crossing, DESTINATION, isFree, placeOf, ringAt } from './rings';

type FlightLeg = momentum.FlightLeg;
type FlightState = momentum.FlightState;

const TUNING = {
  /** Markers stay inside this share of the screen and turn into arrows at its edge. */
  edge: 0.86,
  /**
   * The velocity marker: where the ship is really going. A dot in a ring where its path crosses the plane
   * of the locked ring, an empty ring where it leads if it does not, and an arrow at the edge if that is
   * out of view. Beside it the ship's own speed.
   */
  drift: { dotPx: 8, ringPx: 21, arrowPx: 34, digitPx: 11, beside: 52, slowest: 5, seconds: 30 },
  /** A ring this far out along the nose, cu, tied to the ship by a line of dots. */
  nose: {
    reach: 9.5,
    from: 4,
    px: 17,
    dots: 6,
    dotPx: 2.6,
    roof: { dots: 4, from: 19, to: 36, px: 3.4 },
  },
  /** The path of a ship that coasts on: a faint dotted line with a tick every half second. */
  path: { seconds: 2, ticks: 4, between: 5, tickPx: 7, dotPx: 2.4, alpha: 0.55 },
  /** Dots that run out of the drift dot while thrusting: the way the push moves it. */
  push: { dots: 5, px: 6, reach: 150, runs: 1.6 },
  /** What a ring gives and a hit costs, in shares of light speed, written over the ship. */
  change: { seconds: 1.5, above: 3.6, rise: 2.2 },
  /** While a chain of rings lives, dots round the locked ring go out one by one until its time is up. */
  chain: { dots: 40, size: 3.2, minPx: 3, maxPx: 9, outside: 1.12 },
  /** Faint chevrons along the line of the course, from ring to ring. */
  course: { every: 70, clear: 60, look: 1500, size: 5, minPx: 4, maxPx: 13, alpha: 0.42 },
  gate: {
    /** A ring that has been flown through stays as a thin shadow. */
    taken: { alpha: 0.16, widthPx: 2, look: 900 },
    ...{ look: 2600, widthPx: 4, nextWidthPx: 7, later: 0.35 },
    /**
     * The next gate stands out from any distance and through rocks: a glow, brackets that never get
     * smaller than this, and rings that close in on it. All of it is gone once the gate itself is
     * this many times as large as the brackets, so that it never covers the ship or the dot.
     */
    beacon: {
      px: 62,
      glow: 2.2,
      rings: 2,
      runs: 0.7,
      reach: 3,
      widthPx: 3,
      goneAt: 3,
      arrowPx: 40,
    },
    /** A ring is a short tube, so that its two edges show which way it faces, cu. */
    deep: 5,
    /** Chevrons run from the rim toward the middle. Shares of the radius. */
    chevrons: { count: 4, from: 0.86, to: 0.5, size: 0.13, minPx: 5, maxPx: 34, runs: 0.9 },
  },
  goal: { px: 26, minHoopPx: 6 },
  /**
   * Nothing out in space may cover the ship: inside a disc around it, `radius` cu wide at the ship,
   * markers fade to `left` and names move to its side, `gap` px away.
   */
  clear: { radius: 4.4, left: 0.06, gap: 14, labelPx: 40 },
  /** While the ship hangs in a stall, a ring closes on it. It arrives when the engine works again. */
  stall: { from: 9, to: 2.7, widthPx: 5, inner: 0.35 },
  /** Rocks that the present drift leads into, within this many seconds. */
  threat: { seconds: 2, margin: 5, widthPx: 4.5, urgent: 0.9, blink: 14, warnPx: 30, lift: 1.7 },
  orb: { look: 1500, size: 3.4, minPx: 6, maxPx: 26 },
  wisp: { look: 900, size: 2.6, minPx: 6, maxPx: 20 },
  /** The meters grow and shrink with the ship: they are drawn for a ship this large, px per cu. */
  meters: { perCu: 28, least: 0.7, most: 1.55 },
  /** `low` is a share of the tank. */
  fuel: { px: 112, drop: 8, low: 0.2, blink: 10 },
  /** A row of pips under the fuel arc, one for each boost the ship can hold. */
  pips: { px: 9, ringPx: 12, gap: 30, drop: 138 },
  /**
   * The dodge: a white arc that shows the model's own readiness. When a rock is close and the dodge is
   * ready, arrows come up left and right of the ship, and the word too until it was used `teach` times.
   */
  dodge: {
    px: 90,
    arrowPx: 26,
    away: 128,
    pop: 0.35,
    flash: 0.6,
    /** None while the prototype page writes its own prompt, which names the button. */
    teach: 0,
    within: 1.4,
    below: 7,
  },
  /**
   * The nearest thing of a kind carries its name, for the first few of the kind. A name that would
   * touch another one is left out. `gap` is the room it needs to each side, px.
   */
  /** The page writes speed and hull in the two top corners, so names stay out of them. */
  label: { count: 3, look: 900, gap: { x: 190, y: 34 }, corner: { x: 350, y: 220 } },
};

/** Places on the screen are counted from its middle, as if it were 1080 high. */
const HALF_HEIGHT = 540;

const SIGN = {
  rock: '#ff9a63',
  fuel: '#8adfff',
  boost: '#ffe96b',
  gate: '#a6ffca',
  goal: '#ffffff',
  loss: '#ff8a98',
};
/** Boost is yellow and fuel is blue, both out in space and on the meters by the ship. */
export const BOOST = new Color('#ffde2e');
export const GATE = GAME_COLORS.gain;
/** Same colour as the lamp on the hull, see `fx.ts`. */
export const NOSE = new Color('#ffb84d');
const WHITE = new Color(1, 1, 1);

export interface ScreenPoint {
  /** Reference pixels from the centre, +y up, 540 to the top. */
  x: number;
  y: number;
  /** Held at the edge, because the point is outside the view or behind it. */
  held: boolean;
}

const probe = new Vector3();

/** Where a world point is on the screen. Points out of view are held at the edge, on their side. */
export function onScreen(
  p: Vector3,
  camera: PerspectiveCamera,
  edge: number,
  out: ScreenPoint,
): ScreenPoint {
  probe.copy(p).applyMatrix4(camera.matrixWorldInverse);
  const behind = probe.z > -0.01;
  const halfY = Math.tan((camera.fov * Math.PI) / 360);
  const depth = Math.max(0.01, Math.abs(probe.z));
  let x = probe.x / (depth * halfY * camera.aspect);
  let y = probe.y / (depth * halfY);
  const reach = Math.max(Math.abs(x), Math.abs(y));
  out.held = behind || reach > edge;
  if (out.held) {
    if (reach < 1e-6) y = -1;
    const k = edge / Math.max(reach, 1e-6);
    x *= k;
    y *= reach < 1e-6 ? edge : k;
  }
  out.x = x * HALF_HEIGHT * camera.aspect;
  out.y = y * HALF_HEIGHT;
  return out;
}

/** Reference pixels per cu at the distance of a point. */
function pxPerCu(p: Vector3, camera: PerspectiveCamera): number {
  const depth = Math.max(1, -probe.copy(p).applyMatrix4(camera.matrixWorldInverse).z);
  return 540 / (Math.tan((camera.fov * Math.PI) / 360) * depth);
}

/** How far a name has to move sideways to stay off the ship. `x`, `y`: its top middle, from the ship. */
export function asideBy(x: number, y: number, halfWidth: number, free: number): number {
  const { gap, labelPx } = TUNING.clear;
  // The nearest height of the name to the ship.
  const near = Math.max(0, Math.max(-y, y - labelPx));
  if (near >= free) return 0;
  const room = Math.sqrt(free * free - near * near) + halfWidth + gap;
  return Math.abs(x) >= room ? 0 : (x < 0 ? -room : room) - x;
}

/** A name with its top middle at `x`, `y` would touch what the page writes in a top corner. */
export function inCorner(x: number, y: number, halfWidth: number, aspect: number): boolean {
  const { corner } = TUNING.label;
  return y > HALF_HEIGHT - corner.y && Math.abs(x) + halfWidth > HALF_HEIGHT * aspect - corner.x;
}

/** A rock's speed is read over this long, because it may swing, s. */
const MOMENT = 1 / 120;
const rockNow: momentum.Dir = [0, 0, 0];
const rockSoon: momentum.Dir = [0, 0, 0];

/** Seconds until the present drift comes closest to a rock, and how far from its centre. */
export function closestPass(
  rock: FlightLeg['rocks'][number],
  pose: FlightPose,
): { seconds: number; distance: number } {
  const { t, pace, position: p, velocity: v } = pose;
  const now = momentum.rockAt(rock, t, rockNow);
  const soon = momentum.rockAt(rock, t + MOMENT, rockSoon);
  const dx = now[0] - p.x;
  const dy = now[1] - p.y;
  const dz = now[2] + p.z;
  const ux = v.x - ((soon[0] - now[0]) / MOMENT) * pace;
  const uy = v.y - ((soon[1] - now[1]) / MOMENT) * pace;
  const uz = -v.z - ((soon[2] - now[2]) / MOMENT) * pace;
  const speed2 = ux * ux + uy * uy + uz * uz;
  const seconds = speed2 > 0 ? Math.max(0, (dx * ux + dy * uy + dz * uz) / speed2) : 0;
  const distance = Math.hypot(dx - ux * seconds, dy - uy * seconds, dz - uz * seconds);
  return { seconds, distance };
}

/** Everything the ship's computer draws over the flight. */
export class FlightHud {
  private readonly a = new Vector3();
  private readonly middle = new Vector3();
  private readonly normal = new Vector3();
  private readonly side = new Vector3();
  private readonly rise = new Vector3();
  private readonly here = new Vector3();
  private readonly drift: ScreenPoint = { x: 0, y: 0, held: false };
  private readonly other: ScreenPoint = { x: 0, y: 0, held: false };
  private readonly signs: ScreenPoint[] = [];
  /** Seconds until the nearest rock on the ship's path. */
  private danger = Infinity;
  private wasReady = true;
  private pop = 0;
  private flash = 0;
  private readonly rock: momentum.Dir = [0, 0, 0];
  /** The whole time of the chain of rings that lives now, s. */
  private chainFull = 0;
  /** How long the present stall lasts, s. */
  private hang = 1;
  private w: number | null = null;
  private change = { text: '', color: '', left: 0 };
  private camera!: PerspectiveCamera;
  private readonly ship: ScreenPoint = { x: 0, y: 0, held: false };
  private free = 0;
  /** A rock had the red ring in the last frame drawn. */
  threatened = false;

  constructor(
    private readonly marks: Marks,
    /** The ship's own meters and pointers, which may stand close to it. */
    private readonly own: Marks,
    private readonly labels: Labels,
  ) {}

  handle(events: readonly momentum.FlightEvent[], s: FlightState, dt: number): void {
    const share = 100 * (Math.tanh(s.w) - Math.tanh(this.w ?? s.w));
    this.w = s.w;
    this.change.left = Math.max(0, this.change.left - dt / TUNING.change.seconds);
    const text = share.toFixed(Math.abs(share) < 0.95 ? 1 : 0);
    if (Number(text) > 0 && events.some((e) => e.type === 'gate'))
      this.change = {
        text: s.chain > 1 ? `+${text}% · chain ${s.chain}` : `+${text}%`,
        color: SIGN.gate,
        left: 1,
      };
    if (Number(text) < 0 && events.some((e) => e.type === 'hit'))
      this.change = { text: `−${text.slice(1)}%`, color: SIGN.loss, left: 1 };
    const { pop, flash } = TUNING.dodge;
    this.pop = Math.max(0, this.pop - dt / pop);
    this.flash = Math.max(0, this.flash - dt / flash);
    if (events.some((e) => e.type === 'flipReset' || e.type === 'dodgeReady')) this.flash = 1;
    this.chainFull = s.chain > 0 ? Math.max(this.chainFull, s.chainLeft) : 0;
    if (events.some((e) => e.type === 'stall')) this.hang = Math.max(s.stall, 0.1);
  }

  draw(
    leg: FlightLeg,
    s: FlightState,
    pose: FlightPose,
    camera: PerspectiveCamera,
    time: number,
    lock: number,
  ): void {
    this.here.copy(pose.position);
    this.marks.begin(camera);
    this.labels.begin();
    this.signs.length = 0;
    this.camera = camera;
    this.own.begin(camera);
    onScreen(pose.position, camera, 2, this.ship);
    this.free = TUNING.clear.radius * pxPerCu(pose.position, camera);
    this.marks.keepClear(this.ship.x, this.ship.y, this.free, TUNING.clear.left);
    // Gates come first: they matter most, so their names win where two would touch.
    this.gates(leg, s, camera, time, lock);
    this.orbs(leg, s, time);
    this.wisps(leg, s);
    this.rocks(leg, s, pose, time);
    this.aim(isFree(leg) ? null : ringAt(leg, lock), s, pose, camera, time);
    this.meters(s, pose, camera, time);
    this.chain(ringAt(leg, lock), s);
    this.gain(pose, camera);
    this.stall(s, pose);
    this.labels.end();
    this.marks.end();
    this.own.end();
  }

  /** Writes a name below a point, unless it would cover one that is already there. */
  private sign(text: string, color: string, x: number, y: number, z: number): void {
    const { camera, signs } = this;
    const { gap } = TUNING.label;
    const at = onScreen(this.a.set(x, y, z), camera, 1, { x: 0, y: 0, held: false });
    if (at.held) return;
    const half = this.labels.halfWidth(text, color);
    const aside = asideBy(at.x - this.ship.x, at.y - this.ship.y, half, this.free);
    if (aside !== 0) {
      const p = this.a.set(x, y, z);
      const cu = aside / pxPerCu(p, camera);
      p.addScaledVector(probe.setFromMatrixColumn(camera.matrixWorld, 0), cu);
      ({ x, y, z } = p);
      at.x += aside;
    }
    if (inCorner(at.x, at.y, half, camera.aspect)) return;
    if (signs.some((o) => Math.abs(o.x - at.x) < gap.x && Math.abs(o.y - at.y) < gap.y)) return;
    signs.push(at);
    this.labels.add(text, color, x, y, z, Math.tan((camera.fov * Math.PI) / 360));
  }

  /** How far a thing of the leg is from the ship, cu. */
  private away(o: { x: number; y: number; z: number }): number {
    return this.here.distanceTo(probe.set(o.x, o.y, -o.z));
  }

  private gates(
    leg: FlightLeg,
    s: FlightState,
    camera: PerspectiveCamera,
    time: number,
    lock: number,
  ): void {
    if (isFree(leg)) return;
    const { gate, goal } = TUNING;
    this.course(leg, camera);
    leg.gates.forEach((g, i) => {
      if (s.gateTaken[i]) this.shadow(g);
      if (s.gateTaken[i] || (this.away(g) > gate.look && i !== lock)) return;
      this.ring(g, i === lock, GATE, camera, time);
      if (i === lock) this.sign('SPEED GATE', SIGN.gate, g.x, g.y - g.radius, -g.z);
    });
    const d = leg.destination;
    if (lock === DESTINATION) this.ring(d, true, GAME_COLORS.anchor, camera, time);
    else {
      const at = onScreen(this.a.set(d.x, d.y, -d.z), camera, TUNING.edge, this.other);
      // One arrow at the edge is enough, and it belongs to the locked ring.
      if (at.held) return;
      const normal = this.normal;
      placeOf(d, this.middle, normal);
      const { x, y, z } = this.middle;
      this.marks.hoop(x, y, z, d.radius, GAME_COLORS.anchor, 2, 1, {
        widthPx: goal.minHoopPx,
        normal,
      });
      this.marks.glyph(Glyph.Diamond, x, y, z, 4, 12, 20, GAME_COLORS.anchor, 2, 0.9);
    }
    this.sign(d.name.toUpperCase(), SIGN.goal, d.x, d.y - d.radius, -d.z);
  }

  private shadow(g: FlightLeg['gates'][number]): void {
    const { alpha, widthPx, look } = TUNING.gate.taken;
    const near = 1 - this.away(g) / look;
    if (near <= 0) return;
    placeOf(g, this.middle, this.normal);
    const { x, y, z } = this.middle;
    this.marks.hoop(x, y, z, g.radius, WHITE, 1, alpha * Math.min(1, 2 * near), {
      widthPx,
      normal: this.normal,
    });
  }

  private ring(
    g: FlightLeg['gates'][number],
    locked: boolean,
    color: Color,
    camera: PerspectiveCamera,
    time: number,
  ): void {
    const { marks, middle, normal } = this;
    const { gate } = TUNING;
    placeOf(g, middle, normal);
    if (locked) this.beacon(g.radius, color, camera, time);
    const alpha = locked ? 1 : gate.later;
    const widthPx = locked ? gate.nextWidthPx : gate.widthPx;
    for (const k of [-0.5, 0.5]) {
      const { x, y, z } = this.a.copy(middle).addScaledVector(normal, k * gate.deep);
      marks.hoop(x, y, z, g.radius, color, 1.6, alpha, { widthPx: widthPx * 0.7, normal });
    }
    this.chevrons(g.radius, color, camera, alpha, time);
  }

  /** Small chevrons that lead from one ring to the next, and to the destination. */
  private course(leg: FlightLeg, camera: PerspectiveCamera): void {
    const { every, clear, look, size, minPx, maxPx, alpha } = TUNING.course;
    const { a, side, rise, marks } = this;
    const stops = [...leg.gates, leg.destination];
    for (let i = 0; i + 1 < stops.length; i++) {
      const from = stops[i]!;
      const to = stops[i + 1]!;
      side.set(to.x - from.x, to.y - from.y, from.z - to.z);
      const length = side.length();
      side.divideScalar(length);
      rise.copy(side).transformDirection(camera.matrixWorldInverse);
      const turn = Math.atan2(-rise.x, rise.y);
      for (let k = clear + every / 2; k < length - clear; k += every) {
        a.set(from.x, from.y, -from.z).addScaledVector(side, k);
        const near = 1 - a.distanceTo(this.here) / look;
        const { x, y, z } = a;
        if (near > 0) {
          const icon = Glyph.Arrow;
          marks.glyph(icon, x, y, z, size, minPx, maxPx, GATE, 1.1, alpha * near, 0, turn);
        }
      }
    }
  }

  /** The time left to take the next ring of a chain. */
  private chain(ring: FlightLeg['gates'][number], s: FlightState): void {
    if (s.chain <= 0 || this.chainFull <= 0) return;
    const { dots, size, minPx, maxPx, outside } = TUNING.chain;
    const { marks, middle, normal, side, rise, a } = this;
    placeOf(ring, middle, normal);
    side.set(0, 1, 0).cross(normal);
    // A ring that lies flat has no side of its own.
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    rise.crossVectors(normal, side);
    const lit = Math.ceil((dots * s.chainLeft) / this.chainFull);
    for (let i = 0; i < lit; i++) {
      const turn = (2 * Math.PI * i) / dots;
      a.copy(middle)
        .addScaledVector(side, ring.radius * outside * Math.sin(turn))
        .addScaledVector(rise, ring.radius * outside * Math.cos(turn));
      marks.glyph(Glyph.Dot, a.x, a.y, a.z, size, minPx, maxPx, BOOST, 2, 1);
    }
  }

  private stall(s: FlightState, pose: FlightPose): void {
    if (s.stall <= 0) return;
    const { from, to, widthPx, inner } = TUNING.stall;
    const { x, y, z } = pose.position;
    const left = Math.min(1, s.stall / this.hang);
    const radius = to + (from - to) * left;
    this.own.hoop(x, y, z, radius, WHITE, 2.4, 1 - 0.5 * left, { widthPx, billboard: true });
    // Where it is going to arrive.
    this.own.hoop(x, y, z, to, WHITE, 1.2, inner, { widthPx: 2, billboard: true });
  }

  private gain(pose: FlightPose, camera: PerspectiveCamera): void {
    const { text, color, left } = this.change;
    if (left <= 0) return;
    const { above, rise } = TUNING.change;
    const p = this.a.setFromMatrixColumn(camera.matrixWorld, 1);
    p.multiplyScalar(above + rise * (1 - left)).add(pose.position);
    const spread = Math.tan((camera.fov * Math.PI) / 360);
    this.labels.add(text, color, p.x, p.y, p.z, spread, Math.min(1, 3 * left), 1.7);
  }

  /** Around `middle`. */
  private beacon(radius: number, color: Color, camera: PerspectiveCamera, time: number): void {
    const { px, glow, rings, runs, reach, widthPx, goneAt, arrowPx } = TUNING.gate.beacon;
    const { marks, middle } = this;
    const at = onScreen(middle, camera, TUNING.edge, this.other);
    if (at.held) {
      const turn = Math.atan2(-at.x, at.y);
      marks.screenGlyph(Glyph.Arrow, at.x, at.y, arrowPx, color, 2.4, 1, 0, turn);
      marks.screenGlyph(Glyph.Glow, at.x, at.y, arrowPx * glow, color, 1, 0.5);
      return;
    }
    // Size of the ring on the screen, in the same pixels as the icons.
    const perCu = pxPerCu(middle, camera);
    const own = (radius * perCu * 1.35) / px;
    const size = px * Math.max(1, own);
    const far = Math.min(1, Math.max(0, (goneAt - own) / (goneAt - 1)));
    if (far <= 0) return;
    const beat = 0.75 + 0.25 * Math.sin(time * 5);
    marks.screenGlyph(Glyph.Glow, at.x, at.y, size * glow, color, 1, 0.55 * far * beat);
    marks.screenGlyph(Glyph.Reticle, at.x, at.y, size, color, 2, far, 0);
    const { x, y, z } = middle;
    for (let i = 0; i < rings; i++) {
      const k = (time * runs + i / rings) % 1;
      const wide = (size / perCu) * (1 + (reach - 1) * (1 - k) ** 2);
      marks.hoop(x, y, z, wide, color, 1.6, 0.8 * far * k, { widthPx, billboard: true });
    }
  }

  /** In the plane through `middle` that faces `normal`. */
  private chevrons(
    radius: number,
    color: Color,
    camera: PerspectiveCamera,
    alpha: number,
    time: number,
  ): void {
    const { count, from, to, size, minPx, maxPx, runs } = TUNING.gate.chevrons;
    const { a, marks, middle, normal, side, rise } = this;
    side.set(0, 1, 0);
    if (Math.abs(normal.y) > 0.99) side.set(0, 0, 1);
    side.cross(normal).normalize();
    rise.crossVectors(normal, side);
    const k = (time * runs) % 1;
    const reach = radius * (from + (to - from) * k);
    const fade = alpha * Math.sin(Math.PI * (0.15 + 0.85 * k));
    const icon = RESOURCE_GLYPH.boost;
    for (let i = 0; i < count; i++) {
      const angle = ((i + 0.5) / count) * 2 * Math.PI;
      a.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(rise, Math.sin(angle));
      const x = middle.x + a.x * reach;
      const y = middle.y + a.y * reach;
      const z = middle.z + a.z * reach;
      // Icons face the screen, so the way to the middle is taken from the camera.
      a.negate().transformDirection(camera.matrixWorldInverse);
      const turn = Math.atan2(-a.x, a.y);
      marks.glyph(icon, x, y, z, radius * size, minPx, maxPx, color, 1.8, fade, 0, turn);
    }
  }

  private wisps(leg: FlightLeg, s: FlightState): void {
    const { look, size, minPx, maxPx } = TUNING.wisp;
    let named = false;
    leg.wisps.forEach((o, i) => {
      const away = this.away(o);
      if (s.wispTaken[i] || away > look) return;
      const { fuel } = GAME_COLORS;
      const near = Math.min(1, (look - away) / 300);
      this.marks.glyph(RESOURCE_GLYPH.fuel, o.x, o.y, -o.z, size, minPx, maxPx, fuel, 1.6, near);
      if (named || i >= TUNING.label.count) return;
      named = true;
      this.sign('FUEL', SIGN.fuel, o.x, o.y - size * 2, -o.z);
    });
  }

  private orbs(leg: FlightLeg, s: FlightState, time: number): void {
    const { look, size, minPx, maxPx } = TUNING.orb;
    let named = false;
    leg.orbs.forEach((o, i) => {
      const away = this.away(o);
      if (s.orbTaken[i] || away > look) return;
      const near = Math.min(1, (look - away) / 400);
      const beat = size * (1 + 0.08 * Math.sin(time * 4 + i));
      this.marks.glyph(Glyph.Dot, o.x, o.y, -o.z, beat, minPx, maxPx, BOOST, 1.8, near);
      if (named || i >= TUNING.label.count || away > TUNING.label.look) return;
      named = true;
      this.sign('BOOST', SIGN.boost, o.x, o.y - size * 2, -o.z);
    });
  }

  /** Outlines only the rocks that the present drift would hit. All others are left plain. */
  private rocks(leg: FlightLeg, s: FlightState, pose: FlightPose, time: number): void {
    const { threat, label } = TUNING;
    const { marks, a } = this;
    let named = false;
    this.danger = Infinity;
    this.threatened = false;
    leg.rocks.forEach((r, i) => {
      if (s.rockHit[i]) return;
      const [x, y, z] = momentum.rockAt(r, pose.t, this.rock);
      const away = this.away({ x, y, z });
      if (away > label.look * 2) return;
      const { seconds, distance } = closestPass(r, pose);
      const hits = distance < r.radius + threat.margin && seconds < threat.seconds;
      if (hits) {
        this.danger = Math.min(this.danger, seconds);
        this.threatened = true;
        const near = 1 - seconds / threat.seconds;
        const blink = seconds < threat.urgent ? 0.65 + 0.35 * Math.sin(time * threat.blink) : 1;
        marks.hoop(x, y, -z, r.radius * 1.25, GAME_COLORS.loss, 2.2, (0.5 + 0.5 * near) * blink, {
          widthPx: threat.widthPx,
          billboard: true,
        });
        a.set(x, y + r.radius * threat.lift, -z);
        marks.glyph(Glyph.Warning, a.x, a.y, a.z, 5, 18, threat.warnPx, GAME_COLORS.loss, 2, blink);
      }
      if (named || i >= label.count || away > label.look) return;
      named = true;
      this.sign('ROCK', SIGN.rock, x, y - r.radius, -z);
    });
  }

  /** White is where the ship is going, amber is where the nose points. */
  private aim(
    ring: FlightLeg['gates'][number] | null,
    s: FlightState,
    pose: FlightPose,
    camera: PerspectiveCamera,
    time: number,
  ): void {
    const { marks, own, a, drift, rise, other } = this;
    const { path, push, nose } = TUNING;
    const { position: p, velocity: v, push: n } = pose;
    const { dotPx, ringPx, arrowPx, digitPx, beside, slowest, seconds } = TUNING.drift;
    const speed = v.length();
    const moving = speed > slowest;
    if (moving) {
      const steps = path.ticks * path.between;
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        a.copy(p).addScaledVector(v, k * path.seconds);
        const px = i % path.between === 0 ? path.tickPx : path.dotPx;
        marks.glyph(Glyph.Dot, a.x, a.y, a.z, 0, px, px, WHITE, 1.4, path.alpha * (1 - 0.5 * k));
      }
      const crosses = ring !== null && crossing(ring, p, v, seconds, a);
      if (!ring) a.copy(p).addScaledVector(v, seconds);
      onScreen(a, camera, TUNING.edge, drift);
      if (drift.held) {
        const turn = Math.atan2(-drift.x, drift.y);
        marks.screenGlyph(Glyph.Arrow, drift.x, drift.y, arrowPx, WHITE, 1.8, 1, 0, turn);
      } else {
        marks.screenGlyph(Glyph.Circle, drift.x, drift.y, ringPx, WHITE, 1.4, 0.9);
        if (crosses) marks.screenGlyph(Glyph.Dot, drift.x, drift.y, dotPx, WHITE, 1.8, 1);
      }
      const x = drift.x + (drift.x > 0 && drift.held ? -beside : beside);
      marks.screenText(String(Math.round(speed)), x, drift.y, digitPx, WHITE, 1.4, 0.9);
    } else onScreen(p, camera, TUNING.edge, drift);

    // Without a front there is nothing to show until a push is held.
    if (!pose.aiming) return;
    for (let i = 1; i <= nose.dots; i++) {
      const reach = nose.from + ((nose.reach - nose.from) * i) / (nose.dots + 1);
      a.copy(p).addScaledVector(n, reach);
      own.glyph(Glyph.Dot, a.x, a.y, a.z, 0, nose.dotPx, nose.dotPx, NOSE, 1.6, 0.9);
    }
    a.copy(p).addScaledVector(n, nose.reach);
    const gain = s.thrusting ? 2.6 : 1.8;
    const { x: ax, y: ay, z: az } = a;
    // On the screen the push acts along this, as the player sees it.
    a.copy(n).transformDirection(camera.matrixWorldInverse);
    if (pose.gravity) {
      const turn = Math.atan2(-a.x, a.y);
      own.glyph(Glyph.Arrow, ax, ay, az, 0, nose.px * 1.5, nose.px * 1.5, NOSE, gain, 1, 0, turn);
    } else {
      own.glyph(Glyph.Circle, ax, ay, az, 0, nose.px, nose.px, NOSE, gain, 1);
      own.glyph(Glyph.Dot, ax, ay, az, 0, 4, 4, NOSE, gain, 1);
    }
    // A tick on the roof's side of the pointer, so that roll can be read without seeing the dome.
    const { roof } = nose;
    const { x: hx, y: hy } = a;
    onScreen(rise.set(ax, ay, az), camera, 2, other);
    rise.copy(pose.up).transformDirection(camera.matrixWorldInverse);
    for (let i = 0; i < roof.dots; i++) {
      const px = roof.from + ((roof.to - roof.from) * i) / (roof.dots - 1);
      own.screenGlyph(
        Glyph.Dot,
        other.x + rise.x * px,
        other.y + rise.y * px,
        roof.px,
        NOSE,
        gain,
        1,
      );
    }
    if (!s.thrusting) return;

    for (let i = 0; i < push.dots; i++) {
      const k = (i / push.dots + time * push.runs) % 1;
      const x = drift.x + hx * k * push.reach;
      const y = drift.y + hy * k * push.reach;
      marks.screenGlyph(Glyph.Dot, x, y, push.px, NOSE, 1.8, 1 - k);
    }
  }

  /** Under the ship: fuel as a blue arc, the dodge as a white one inside it, boosts as yellow pips. */
  private meters(s: FlightState, pose: FlightPose, camera: PerspectiveCamera, time: number): void {
    const { fuel, pips, edge } = TUNING;
    const { maxFuel, maxCharges } = momentum.FLIGHT_TUNING;
    const left = pose.fuel / maxFuel;
    const { own: marks } = this;
    const at = onScreen(pose.position, camera, edge, this.other);
    if (at.held) return;
    const { perCu, least, most } = TUNING.meters;
    const grown = pxPerCu(pose.position, camera) / perCu;
    const k = Math.min(most, Math.max(least, grown));
    const color = left < fuel.low ? GAME_COLORS.loss : GAME_COLORS.fuel;
    const y = at.y - fuel.drop * k;
    const gain = s.thrusting ? 2.4 : 1.6;
    // An empty arc would be easy to miss, so it blinks.
    const shown = left > 0 ? 1 : 0.6 + 0.4 * Math.sin(time * fuel.blink);
    marks.screenGlyph(Glyph.Arc, at.x, y, fuel.px * k, color, gain, shown, left);
    this.dodge(s, pose, at.x, at.y, k);
    for (let i = 0; i < maxCharges; i++) {
      const x = at.x + (i - (maxCharges - 1) / 2) * pips.gap * k;
      marks.screenGlyph(Glyph.Circle, x, at.y - pips.drop * k, pips.ringPx, BOOST, 1.2, 0.6);
      if (i < s.boostCharges)
        marks.screenGlyph(Glyph.Dot, x, at.y - pips.drop * k, pips.px, BOOST, 2, 1);
    }
  }

  private dodge(s: FlightState, pose: FlightPose, x: number, y: number, k: number): void {
    const { dodge, fuel } = TUNING;
    const { own: marks, flash } = this;
    const ready = s.dodgeReady >= 1;
    if (ready && !this.wasReady) this.pop = 1;
    this.wasReady = ready;
    const arcY = y - fuel.drop * k;
    const px = k * dodge.px * (1 + 0.12 * flash);
    const gain = 1.2 + 3 * flash;
    marks.screenGlyph(Glyph.Arc, x, arcY, px, WHITE, gain, ready ? 0.95 : 0.45, s.dodgeReady);
    if (!ready || (this.danger > dodge.within && flash <= 0)) return;
    const lit = Math.max(this.pop, flash);
    const size = dodge.arrowPx * (1 + 0.6 * lit);
    for (const side of [-1, 1]) {
      const at = x + side * k * (dodge.away + 26 * lit);
      const turn = (-side * Math.PI) / 2;
      marks.screenGlyph(Glyph.Arrow, at, y, size, WHITE, 1.3 + 2 * lit, 0.8, 0, turn);
    }
    if (s.dodges >= dodge.teach) return;
    const p = pose.position;
    // Written over anything else: right now it is the word that helps.
    const spread = Math.tan((this.camera.fov * Math.PI) / 360);
    this.a.set(0, -1, 0).transformDirection(this.camera.matrixWorld);
    this.a.multiplyScalar(dodge.below).add(p);
    this.labels.add('DODGE', SIGN.goal, this.a.x, this.a.y, this.a.z, spread);
  }
}
