import { Color, type PerspectiveCamera, Vector3 } from 'three';
import { map, momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import { Glyph, type Marks, RESOURCE_GLYPH } from '../cruise/marks';
import type { AheadRims, TakenKind } from './ahead';
import { AIM_DIM, type Aim, drawAim } from './aim';
import type { ApproachRim } from './approach';
import { ChargeDial, flowWords } from './charge-dial';
import { drawGroove, type GrooveSign } from './groove-sign';
import { drawHeld, type HeldWay } from './held-way';
import type { Labels } from './labels';
import { landmarkOf, stationOf } from './landmark';
import { systemName } from './landmark-system';
import { mistThere } from './mist';
import type { FlightPose } from './pose';
import {
  colorOf,
  crossing,
  DESTINATION,
  isFree,
  isLight,
  isShut,
  middleAt,
  placeOf,
  ringAt,
} from './rings';
import { turnRound } from './sling';
import { drawThrow, type ThrowAhead } from './throw-ahead';

type FlightLeg = momentum.FlightLeg;
type FlightState = momentum.FlightState;

/** The surface that the ship is about to meet, as the model's `landingAhead` foretells it. */
export type Landing = Pick<momentum.Landing, 'kind' | 'seconds' | 'closing' | 'normal'>;

const TUNING = {
  /** The outline of what the camera can stay on: how much wider than it, and its light before and after the press. */
  pick: { wide: 1.12, gain: 1.3, faint: 0.3, clear: 0.75, widthPx: 2, nearest: 1.7 },
  /** Markers stay inside this share of the screen and turn into arrows at its edge. */
  edge: 0.86,
  /**
   * The panels with the clock and with the speed cover the picture so far from the left edge, and from the top and the
   * bottom, reference pixels. A mark that would lie under one goes to its border, so much farther out.
   */
  plates: { wide: 484, top: 268, bottom: 292, clear: 30 },
  /**
   * The velocity marker: where the ship is really going. A dot in a ring where its path crosses the plane
   * of the locked ring, an empty ring where it leads if it does not, and an arrow at the edge if that is
   * out of view. Beside it the ship's own speed.
   */
  drift: { dotPx: 8, ringPx: 21, arrowPx: 34, digitPx: 11, beside: 64, slowest: 5, seconds: 30 },
  /**
   * The sight: a ring where the nose points, as far away as the marker of the drift, so that the two are one inside the
   * other when the ship flies along its nose. A short line of dots at the ship starts toward it. A ship at rest has it
   * where it would be at the speed `rest`, cu/s. Out of view it is an arrow at the edge.
   */
  nose: {
    reach: 9.5,
    from: 4,
    px: 31,
    linePx: 3.6,
    arrowPx: 26,
    rest: 160,
    dots: 6,
    dotPx: 2.6,
    roof: { dots: 4, from: 34, to: 50, px: 3.4 },
  },
  /**
   * The path of a ship that coasts on: a faint dotted line with a tick every half second. On the line of the sling it is
   * the next `turn` of the circle, rad. The marker of the drift is then where the ship goes if it lets go now.
   */
  path: {
    turn: Math.PI / 2,
    swingPx: 5.5,
    seconds: 2,
    ticks: 4,
    between: 5,
    tickPx: 7,
    dotPx: 2.4,
    alpha: 0.55,
  },
  /**
   * Where the nose has to go to get to the ring at the speed `speed`, while more than `least` is missing, cu/s. A slower
   * way would have the mark far out of the picture. It beats so often, rad/s.
   */
  pushMark: { speed: 260, px: 46, glow: 1.9, arrowPx: 30, least: 25, beats: 6 },
  /** The knot of the sling, where its line leaves the picture: its size, and how fast it winds, rad/s. As its line parts it flashes. */
  knot: { px: 34, winds: 4, gain: 1.8, snap: { seconds: 0.35, wide: 2.2 } },
  /**
   * On a plain page the knot is so many times as large, with its name in this size, a share `inside` the edge. The circle
   * that the ship flies round it is drawn whole, this strong.
   */
  hook: { big: 1.5, name: 1.6, inside: 0.18, circle: 0.5, circlePx: 2.5, beat: 0.08, beats: 6 },
  /**
   * With the engine on in mist at least this thick, a speed that grows by less than `rate`, cu/s², is one that the mist
   * holds. The change is smoothed over `seconds`. A ship slower than `least`, cu/s, is only starting.
   */
  held: { thick: 0.5, rate: 14, seconds: 0.25, least: 90 },
  /** So near its top speed, cu/s, a burning ship keeps its speed. */
  top: { near: 3 },
  /** A shut gate says how far the charge is, in the same whole hundredths as the gauge, so many radii or px over its middle. */
  shut: { above: 1.5, px: 62, line: 30 },
  /** Dots that run out of the drift dot while thrusting: the way the push moves it. */
  push: { dots: 5, px: 6, reach: 150, runs: 1.6 },
  /** What a ring gives and a hit costs, in shares of light speed, written over the ship. */
  change: { seconds: 1.5, above: 3.6, rise: 2.2 },
  /** Faint chevrons along the line of the course, from ring to ring. */
  course: { every: 70, clear: 320, look: 1500, size: 5, minPx: 4, maxPx: 13, alpha: 0.42 },
  /**
   * Finds the locked ring: full beyond the first distance, gone inside the second, cu. Behind a rock it is
   * a faint outline.
   */
  marker: {
    ...{
      px: 46,
      glow: 2.2,
      rings: 2,
      runs: 0.7,
      reach: 3,
      widthPx: 3,
      broken: 12,
      digitPx: 10,
      above: 66,
      name: 56,
    },
    edgePx: 40,
    far: { full: 600, gone: 400 },
    outline: { alpha: 0.5, widthPx: 2 },
  },
  /**
   * Below `most` seconds from the locked ring its number counts them in place of the cu. It stays when the marker has
   * gone, `over` radii above the middle, and fades between the last two times.
   */
  arrival: { most: 5, over: 1.25, unit: 0.66, full: 0.9, gone: 0.5 },
  /**
   * Nothing out in space may cover the ship: inside a disc around it, `radius` cu wide at the ship,
   * markers fade to `left` and names move to its side, `gap` px away.
   */
  clear: { radius: 4.4, left: 0.06, gap: 14, labelPx: 40 },
  /** While the ship hangs in a stall, a ring closes on it. It arrives when the engine works again. */
  stall: { from: 9, to: 2.7, widthPx: 5, inner: 0.35 },
  /** Rocks that the present drift leads into, within this many seconds. */
  threat: {
    seconds: 1.5,
    margin: 5,
    widthPx: 4.5,
    urgent: 0.9,
    blink: 14,
    warnPx: 30,
    lift: 1.7,
    edgePx: 46,
  },
  orb: { look: 1500, size: 3.4, minPx: 6, maxPx: 26 },
  wisp: { look: 900, size: 2.6, minPx: 6, maxPx: 20 },
  /**
   * The rim of what the drift will take. It closes in as it lights up, from `far` of its size. Its line is thinner than
   * that of the drift's marker, which stays the one thing with a number.
   */
  rim: { size: 2.1, minPx: 17, maxPx: 40, far: 1.35, gain: 2.4, linePx: 2.2 },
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
   * The landing: an arc outside the others while the ship's way leads onto a surface, in the color of what the field
   * will do there. It closes as the surface comes near. Beside it stands the speed onto the surface. With the belly
   * turned away an arrow shows how to turn it there: at that side of the arc for a roll, in its middle for the nose.
   */
  landing: {
    px: 132,
    gain: 1.7,
    alpha: 0.95,
    /** The share of the arc that is there from the start, and how long before the surface that is, s. */
    least: 0.35,
    seconds: 2,
    digits: { px: 13, x: -176, y: -78 },
    /** The arrow for the nose stands across from the number. Under the arc the words of the page cover it. */
    arrow: { px: 50, gain: 5, x: 176, y: -78 },
    /** With less than this to roll it is the nose that must turn, rad. */
    roll: 0.35,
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
  shut: '#ff8a5c',
};
/** Boost is yellow and fuel is blue, both out in space and on the meters by the ship. */
export const BOOST = new Color('#ffde2e');
export const GATE = GAME_COLORS.gain;
/** Same colour as the lamp on the hull, see `fx.ts`. */
export const NOSE = new Color('#ffb84d');
const WHITE = new Color(1, 1, 1);
/** What the field will do on the surface ahead. */
export const LANDING: Readonly<Record<Landing['kind'], Color>> = {
  glide: GATE,
  bounce: NOSE,
  hit: GAME_COLORS.loss,
  aside: new Color(0.24, 0.27, 0.32),
};
/** The speed that mist holds. */
export const MIST = new Color(0.3, 0.72, 1);
/** The pale light of the ship's own field. */
const KNOT = new Color(0.72, 1, 1);

export interface ScreenPoint {
  /** Reference pixels from the centre, +y up, 540 to the top. */
  x: number;
  y: number;
  /** Held at the edge, because the point is outside the view or behind it. */
  held: boolean;
}

const probe = new Vector3();

/** Where the straight line from a point in view to one out of view leaves the picture. */
export function leaves(
  from: Vector3,
  to: Vector3,
  camera: PerspectiveCamera,
  edge: number,
  at: Vector3,
  out: ScreenPoint,
): ScreenPoint {
  let [inside, outside] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const k = (inside + outside) / 2;
    if (onScreen(at.lerpVectors(from, to, k), camera, edge, out).held) outside = k;
    else inside = k;
  }
  return onScreen(at.lerpVectors(from, to, inside), camera, edge, out);
}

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

/** Moves a mark that would lie under a panel on the left to the nearer open side of it, as one held at the edge. */
export function slideOffPlate(at: ScreenPoint, aspect: number): ScreenPoint {
  const { wide, top, bottom, clear } = TUNING.plates;
  const right = wide + clear - HALF_HEIGHT * aspect;
  const inner = HALF_HEIGHT - (at.y > 0 ? top : bottom) - clear;
  const under = Math.abs(at.y) - inner;
  if (at.x >= right || under <= 0) return at;
  if (right - at.x < under) at.x = right;
  else at.y = Math.sign(at.y) * inner;
  at.held = true;
  return at;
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

const ringMiddle = new Vector3();
const ringNormal = new Vector3();
const ringSide = new Vector3();
const ringRise = new Vector3();

/** A rock's speed is read over this long, because it may swing, s. */
const MOMENT = 1 / 120;
const rockNow: momentum.Dir = [0, 0, 0];
const rockSoon: momentum.Dir = [0, 0, 0];

/** How much of a ring rocks hide from `eye`: the share of its middle and four points of its rim. */
export function hiddenShare(
  leg: FlightLeg,
  s: Pick<FlightState, 'rockHit'>,
  t: number,
  ring: FlightLeg['gates'][number],
  eye: Vector3,
): number {
  placeOf(ring, ringMiddle, ringNormal);
  ringSide.set(0, 1, 0).cross(ringNormal);
  if (ringSide.lengthSq() < 1e-6) ringSide.set(1, 0, 0);
  ringSide.normalize().multiplyScalar(ring.radius);
  ringRise.crossVectors(ringNormal, ringSide);
  const points = [
    ringMiddle.clone(),
    ringMiddle.clone().add(ringSide),
    ringMiddle.clone().sub(ringSide),
    ringMiddle.clone().add(ringRise),
    ringMiddle.clone().sub(ringRise),
  ].map((p) => p.sub(eye));
  let open = points.length;
  const hidden = points.map(() => false);
  leg.rocks.forEach((rock, i) => {
    if (s.rockHit[i] || open === 0) return;
    const [x, y, z] = momentum.rockAt(rock, t, rockNow);
    probe.set(x - eye.x, y - eye.y, -z - eye.z);
    points.forEach((way, k) => {
      if (hidden[k]) return;
      const along = probe.dot(way) / way.lengthSq();
      if (along <= 0 || along >= 1) return;
      const off = probe.lengthSq() - along * along * way.lengthSq();
      if (off > rock.radius * rock.radius) return;
      hidden[k] = true;
      open -= 1;
    });
  });
  return 1 - open / points.length;
}

/** What a pilot reads beside a thing that a ship can hit: the star of the course by its own name, and else a rock. */
export function rockName(leg: FlightLeg, rock: number): string {
  const big = landmarkOf(leg);
  if (big?.rock === rock) return big.kind.toUpperCase();
  if (stationOf(leg)?.rock === rock) return 'STATION';
  return systemName(leg, rock) ?? 'ROCK';
}

/**
 * Seconds until the present drift comes closest to a rock, and how far from its centre. `touch` is when it is at the skin,
 * or within `margin` of it: for a star that is long before. Infinity where it goes by.
 */
export function closestPass(
  rock: FlightLeg['rocks'][number],
  pose: FlightPose,
  margin = 0,
): { seconds: number; distance: number; touch: number } {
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
  const reach = rock.radius + margin;
  const before = distance < reach ? Math.sqrt((reach * reach - distance * distance) / speed2) : 0;
  return { seconds, distance, touch: distance < reach ? Math.max(0, seconds - before) : Infinity };
}

/** Seconds until the ship is at a ring if it closes in on it as it does now. Infinity if it does not. */
export function secondsTo(middle: Vector3, { position, velocity }: FlightPose): number {
  const away = probe.copy(middle).sub(position);
  const far = away.length();
  const closing = velocity.dot(away) / far;
  return closing > 0 ? far / closing : Infinity;
}

/** Everything the ship's computer draws over the flight. */
/**
 * How to turn the belly toward a surface with this normal, in leg axes: `side` is the wing that has to go down, 1 for
 * the right one, or 0 where the nose has to go: `turn` is 0 for up and half a turn for down.
 */
export function bellyTurn(
  { nose, up }: Pick<FlightPose, 'nose' | 'up'>,
  normal: Readonly<momentum.Dir>,
): { side: number; turn: number } {
  const down = new Vector3(-normal[0], -normal[1], normal[2]);
  const right = new Vector3().crossVectors(nose, up);
  // The belly swings away from the wing that goes down, so that is the one on the far side of the surface.
  const roll = Math.atan2(-down.dot(right), -down.dot(up));
  const { roll: least } = TUNING.landing;
  const across = Math.hypot(down.dot(right), down.dot(up));
  if (Math.abs(roll) > least && across > Math.sin(least)) return { side: Math.sign(roll), turn: 0 };
  return { side: 0, turn: down.dot(nose) > 0 ? 0 : Math.PI };
}

/** Something round that the camera can stay on, in the axes of the leg. */
export interface Picked {
  x: number;
  y: number;
  z: number;
  radius: number;
  isHeld: boolean;
}

/** What the last gate is called. The one of a star leads away from it, so it is not called after it. */
const goalOf = ({ gates, destination }: FlightLeg): string =>
  gates.some(isLight) ? 'TO THE NEXT STAR' : destination.name.toUpperCase();

export class FlightHud {
  private readonly a = new Vector3();
  private readonly over = new Vector3();
  private readonly hue = new Color();
  private readonly anchor = new Vector3();
  private readonly out = new Vector3();
  private readonly along = new Vector3();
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
  private mist: readonly momentum.FlightMist[] = [];
  /** What had the red ring in the last frame drawn, by the name beside it. Of several it is the nearest. */
  threatName: string | null = null;
  /** Seconds until the ship touches a part of a rock, by the index of the whole. */
  private readonly parts = new Map<number, number>();
  /** The engine alone can no longer bring the ship to the ring. */
  isLate = false;
  /** The charge of the ship in a system, round the ship. */
  readonly dial = new ChargeDial();
  /** Shows where to push. Only a lesson does. */
  hasPushMark = false;
  /** The sling's line pays out, and that takes speed off the ship. */
  isPaying = false;
  /** How fast the speed changes, cu/s², and what it was. */
  private rate = 0;
  private speed: number | null = null;
  /** The surface that the ship is about to meet. */
  landing: Landing | null = null;
  /** Where the ship crosses the plane of the next ring. */
  ringAim: Aim | null = null;
  held: HeldWay | null = null;
  /** Where a sling thrown now would grip moving gas, on its test page. */
  throwAhead: ThrowAhead | null = null;
  /** How the ship lies to the plane where a star can hold it. */
  groove: GrooveSign | null = null;
  /** For a page to practise on: no meters round the ship, which the page writes itself, and a hook that nobody can miss. */
  isPlain = false;
  /** What the camera would stay on, or stays on. */
  pick: Picked | null = null;
  /** The flash of the swirl at the edge as the line parts, 1 to 0. */
  private snap = 0;

  constructor(
    private readonly marks: Marks,
    /** The ship's own meters and pointers, which may stand close to it. */
    private readonly own: Marks,
    private readonly labels: Labels,
  ) {}

  /** The share of a ring chain's time that is left, or -1 when no chain lives. */
  chainShare = (s: FlightState): number =>
    s.chain > 0 && this.chainFull > 0 ? s.chainLeft / this.chainFull : -1;

  handle(
    events: readonly momentum.FlightEvent[],
    s: FlightState,
    dt: number,
    { gates }: Pick<FlightLeg, 'gates'>,
  ): void {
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
    // In a system a hit costs the ship its collector for a while. The crossing after it is no longer for the lost speed.
    const isSystem = gates.some(isLight);
    if (!isSystem && Number(text) < 0 && events.some((e) => e.type === 'hit'))
      this.change = { text: `−${text.slice(1)}%`, color: SIGN.loss, left: 1 };
    const { pop, flash } = TUNING.dodge;
    this.pop = Math.max(0, this.pop - dt / pop);
    this.flash = Math.max(0, this.flash - dt / flash);
    if (events.some((e) => e.type === 'flipReset' || e.type === 'dodgeReady')) this.flash = 1;
    this.chainFull = s.chain > 0 ? Math.max(this.chainFull, s.chainLeft) : 0;
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    if (dt > 0) {
      const now = (speed - (this.speed ?? speed)) / dt;
      this.rate += (now - this.rate) * (1 - Math.exp(-dt / TUNING.held.seconds));
    }
    this.speed = speed;
    this.snap = Math.max(0, this.snap - dt / TUNING.knot.snap.seconds);
    if (events.some((e) => e.type === 'slingEnd' && e.cause === 'parted')) this.snap = 1;
    if (events.some((e) => e.type === 'stall')) this.hang = Math.max(s.stall, 0.1);
  }

  draw(
    leg: FlightLeg,
    s: FlightState,
    pose: FlightPose,
    camera: PerspectiveCamera,
    time: number,
    lock: number,
    ahead: AheadRims,
    approach?: ApproachRim,
    dt = 0,
  ): void {
    this.here.copy(pose.position);
    this.mist = leg.mist ?? [];
    this.marks.begin(camera);
    this.labels.begin();
    this.signs.length = 0;
    this.camera = camera;
    this.own.begin(camera);
    onScreen(pose.position, camera, 2, this.ship);
    this.free = TUNING.clear.radius * pxPerCu(pose.position, camera);
    this.marks.keepClear(this.ship.x, this.ship.y, this.free, TUNING.clear.left);
    // Gates come first: they matter most, so their names win where two would touch.
    this.gates(leg, s, pose, camera, time, lock, approach);
    this.orbs(leg, s, time, ahead);
    this.wisps(leg, s, ahead);
    this.rocks(leg, s, pose, time);
    // A star has no plane that the way could cross.
    const isRing = !isFree(leg) && !isLight(ringAt(leg, lock));
    this.pass(leg, s, camera);
    this.aim(isRing ? ringAt(leg, lock) : null, s, pose, camera, time);
    if (this.pick) this.outline(this.pick, camera);
    if (this.isPlain) this.plainLanding(pose, camera);
    else this.meters(s, pose, camera, time);
    this.gain(pose, camera);
    this.stall(s, pose);
    if (this.throwAhead && !s.sling) {
      const { x, y, z } = this.throwAhead;
      const seen = onScreen(this.a.set(x, y, -z), camera, TUNING.edge, this.other);
      drawThrow(this.own, this.throwAhead, slideOffPlate(seen, camera.aspect), camera, time);
    }
    if (this.groove) drawGroove(this.groove, pose, camera, this.own, this.labels);
    // Over the engine's own ceiling, or at it, nothing is lost that the engine would have kept.
    const speed = Math.hypot(s.vx, s.vy, s.vz);
    const isFull = s.thrusting && speed > momentum.FLIGHT_TUNING.topSpeed - TUNING.top.near;
    this.dial.losing = isFull ? 0 : -this.rate;
    this.dial.draw(leg, s, pose.position, camera, dt, this.own, this.labels);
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

  /** So many cu above a place in the picture, however the camera leans. */
  private signOver(text: string, color: string, at: Vector3, up: number): void {
    const p = this.over.copy(at);
    p.addScaledVector(probe.setFromMatrixColumn(this.camera.matrixWorld, 1), up);
    this.sign(text, color, p.x, p.y, p.z);
  }

  /** How far a thing of the leg is from the ship, cu. */
  private away(o: { x: number; y: number; z: number }): number {
    return this.here.distanceTo(probe.set(o.x, o.y, -o.z));
  }

  /**
   * The rings themselves are solid things out in space. The display only helps to find the locked one: far
   * away, behind a rock or out of view.
   */
  private gates(
    leg: FlightLeg,
    s: FlightState,
    pose: FlightPose,
    camera: PerspectiveCamera,
    time: number,
    lock: number,
    approach?: ApproachRim,
  ): void {
    if (isFree(leg)) return;
    this.course(leg, camera);
    this.shut(leg, s);
    const { marks, middle, normal } = this;
    const { edgePx, glow, far, outline } = TUNING.marker;
    const ring = ringAt(leg, lock);
    const own = lock === DESTINATION ? GAME_COLORS.anchor : colorOf(ring);
    const color = approach?.tint(own, this.hue) ?? own;
    placeOf(ring, middle, normal);
    middleAt(leg, ring, pose.t, middle);
    const at = slideOffPlate(onScreen(middle, camera, TUNING.edge, this.other), camera.aspect);
    if (at.held) {
      const turn = Math.atan2(-at.x, at.y);
      marks.screenGlyph(Glyph.Arrow, at.x, at.y, edgePx, color, 2.4, 1, 0, turn);
      marks.screenGlyph(Glyph.Glow, at.x, at.y, edgePx * glow, color, 1, 0.5);
      return;
    }
    const away = this.away(ring);
    const share = Math.min(1, Math.max(0, (away - far.gone) / (far.full - far.gone)));
    if (isLight(ring)) return;
    this.number(at, ring.radius, away, share, secondsTo(middle, pose), color, camera);
    if (share <= 0) return;
    const { x, y, z } = middle;
    const hidden = hiddenShare(leg, s, pose.t, ring, camera.position);
    if (hidden > 0)
      marks.hoop(x, y, z, ring.radius, color, 1.4, outline.alpha * hidden * share, {
        widthPx: outline.widthPx,
        normal,
      });
    this.marker(at, color, camera, share * (approach?.beat ?? 1), time, approach?.dashes ?? 0);
    if (lock === DESTINATION && leg.destination.name) {
      // Over the number. Below it the ship is in the way, and the name would be pushed aside, onto something else.
      this.signOver(goalOf(leg), SIGN.goal, middle, this.overNumber(middle, ring.radius));
    }
  }

  /** Where the ship will pass the next ring, on the ring. A shut gate shows the same, dimmer. */
  private pass(leg: FlightLeg, s: FlightState, camera: PerspectiveCamera): void {
    const { ringAim: aim, middle, normal } = this;
    if (!aim || isFree(leg)) return;
    const ring = ringAt(leg, aim.ring);
    placeOf(ring, middle, normal);
    const isDim = aim.ring === DESTINATION && isShut(leg, s);
    const color = drawAim(this.own, aim, ring.radius, { middle, normal }, camera, {
      isLate: this.isLate,
      isDim,
    });
    const at = slideOffPlate(onScreen(middle, camera, TUNING.edge, this.other), camera.aspect);
    if (!at.held) this.count(at, ring.radius, aim.seconds, color, camera, isDim ? AIM_DIM : 1);
  }

  /** What a shut gate waits for, in words over it: the charge, or the rings that are still to be taken. */
  private shut(leg: FlightLeg, s: FlightState): void {
    if (!isShut(leg, s)) return;
    const { x, y, z, radius } = leg.destination;
    const rings = leg.gates.filter((g, i) => !g.isBonus && !isLight(g) && !s.gateTaken[i]).length;
    const share = Math.floor((100 * s.charge) / map.asksOf(leg) + 1e-9);
    const text = rings > 0 ? `${rings} MORE TO OPEN` : `CHARGE ${share}%`;
    // From far away the gate is small, and the words must not cover it.
    const { above, px } = TUNING.shut;
    const at = this.over.set(x, y, -z);
    const up = Math.max(radius * above, px / pxPerCu(at, this.camera));
    // The seconds of the aim stand there already.
    const hasNumber = this.ringAim?.ring === DESTINATION;
    const over = hasNumber ? this.overNumber(at, radius) : up;
    this.signOver(text, SIGN.shut, at, over);
    // Over the charge, one line up. Where nothing is taken the charge says it all.
    const rates = rings > 0 ? null : flowWords(s);
    if (rates?.takes)
      this.signOver(rates.net, rates.color, at, over + TUNING.shut.line / pxPerCu(at, this.camera));
  }

  /** How far over a ring's middle a sign clears the number that stands over the ring, cu. */
  private overNumber(middle: Vector3, radius: number): number {
    const { name, above } = TUNING.marker;
    const px = pxPerCu(middle, this.camera);
    return (Math.max(above, TUNING.arrival.over * radius * px) + name) / px;
  }

  /** How far the ring is: in cu, or in seconds once there are only a few. */
  private number(
    at: ScreenPoint,
    radius: number,
    away: number,
    share: number,
    seconds: number,
    color: Color,
    camera: PerspectiveCamera,
  ): void {
    // The aim has the time to the very plane, and writes it.
    if (this.ringAim) return;
    const { digitPx, above } = TUNING.marker;
    if (seconds >= TUNING.arrival.most) {
      this.marks.screenText(
        String(Math.round(away)),
        at.x,
        at.y + above,
        digitPx,
        color,
        1.3,
        share,
      );
      return;
    }
    this.count(at, radius, seconds, color, camera);
  }

  /** The seconds to a ring, over it. */
  private count(
    at: ScreenPoint,
    radius: number,
    seconds: number,
    color: Color,
    camera: PerspectiveCamera,
    dim = 1,
  ): void {
    const { digitPx, above } = TUNING.marker;
    const { over, unit, full, gone } = TUNING.arrival;
    const alpha = dim * Math.min(1, (seconds - gone) / (full - gone));
    if (alpha <= 0) return;
    const rim = over * radius * pxPerCu(this.middle, camera);
    const y = Math.min(HALF_HEIGHT * TUNING.edge, at.y + Math.max(above, rim));
    const text = seconds.toFixed(1);
    this.marks.screenText(text, at.x, y, digitPx, color, 1.3, alpha);
    // The unit is smaller than the figures, because an S of seven bars is a five as well.
    const px = digitPx * unit;
    const x = at.x + (text.length / 2) * digitPx * 1.5 + px * 1.2;
    this.marks.screenText('S', x, y - digitPx + px, px, color, 1.3, alpha);
  }

  /** Brackets, a glow, and circles that close in. */
  private marker(
    at: ScreenPoint,
    color: Color,
    camera: PerspectiveCamera,
    share: number,
    time: number,
    dashes: number,
  ): void {
    const { px, glow, rings, runs, reach, widthPx, broken } = TUNING.marker;
    const { marks, middle } = this;
    const perCu = pxPerCu(middle, camera);
    const beat = 0.75 + 0.25 * Math.sin(time * 5);
    marks.screenGlyph(Glyph.Glow, at.x, at.y, px * glow, color, 1, 0.45 * share * beat);
    marks.screenGlyph(Glyph.Reticle, at.x, at.y, px, color, 2, share, 0);
    const { x, y, z } = middle;
    for (let i = 0; i < rings; i++) {
      const k = (time * runs + i / rings) % 1;
      const wide = (px / perCu) * (1 + (reach - 1) * (1 - k) ** 2);
      marks.hoop(x, y, z, wide, color, 1.6, 0.8 * share * k, {
        ...{ widthPx, billboard: true },
        dashes: dashes > 0.5 ? broken : 0,
        fill: 0.5,
      });
    }
  }

  /** Small chevrons that lead from one ring to the next, and to the destination. */
  private course(leg: FlightLeg, camera: PerspectiveCamera): void {
    const { every, clear, look, size, minPx, maxPx, alpha } = TUNING.course;
    const { a, side, rise, marks } = this;
    // In an open system the pilot finds the way, and the computer has a line of its own.
    if (leg.gates.some(isLight)) return;
    const stops = [...leg.gates.filter((g) => !g.isBonus), leg.destination];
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

  /** The gas has flung the ship, or held it back, by so much, cu/s. It stands over the ship for a moment. */
  flung(by: number): void {
    const text = `${by > 0 ? '+' : '−'}${Math.round(Math.abs(by))} ${by > 0 ? 'FLUNG' : 'SPEED'}`;
    this.change = { text, color: by > 0 ? SIGN.gate : SIGN.loss, left: 1 };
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

  private rim(kind: TakenKind, i: number, { x, y, z }: momentum.FlightPickup, ahead: AheadRims) {
    const level = ahead.of(kind, i);
    if (level === 0) return;
    const { size, minPx, maxPx, far, gain, linePx } = TUNING.rim;
    const wide = far + (1 - far) * level;
    const own = size * TUNING[kind === 'orbs' ? 'orb' : 'wisp'].size * wide;
    const [least, most] = [minPx * wide, maxPx * wide];
    this.marks.glyph(Glyph.Circle, x, y, -z, own, least, most, WHITE, gain, level, linePx);
  }

  private wisps(leg: FlightLeg, s: FlightState, ahead: AheadRims): void {
    const { look, size, minPx, maxPx } = TUNING.wisp;
    let named = false;
    leg.wisps.forEach((o, i) => {
      const away = this.away(o);
      if (s.wispTaken[i] || away > look) return;
      this.rim('wisps', i, o, ahead);
      const { fuel } = GAME_COLORS;
      const near = Math.min(1, (look - away) / 300);
      this.marks.glyph(RESOURCE_GLYPH.fuel, o.x, o.y, -o.z, size, minPx, maxPx, fuel, 1.6, near);
      if (named || i >= TUNING.label.count) return;
      named = true;
      this.sign('FUEL', SIGN.fuel, o.x, o.y - size * 2, -o.z);
    });
  }

  private orbs(leg: FlightLeg, s: FlightState, time: number, ahead: AheadRims): void {
    const { look, size, minPx, maxPx } = TUNING.orb;
    let named = false;
    leg.orbs.forEach((o, i) => {
      const away = this.away(o);
      if (s.orbTaken[i] || away > look) return;
      this.rim('orbs', i, o, ahead);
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
    this.threatName = null;
    // A drawn-out star is several balls. It has one ring, round the whole, when the ship is about to touch any of them.
    const { parts } = this;
    parts.clear();
    leg.rocks.forEach((r, i) => {
      if (r.of === undefined || s.rockHit[i]) return;
      const { touch } = closestPass(r, pose, threat.margin);
      parts.set(r.of, Math.min(touch, parts.get(r.of) ?? Infinity));
    });
    leg.rocks.forEach((r, i) => {
      if (r.of !== undefined || s.rockHit[i]) return;
      const [x, y, z] = momentum.rockAt(r, pose.t, this.rock);
      const away = this.away({ x, y, z });
      if (away > label.look * 2) return;
      const { touch } = closestPass(r, pose, threat.margin);
      const seconds = Math.min(touch, parts.get(i) ?? Infinity);
      // The star that has hold of the ship leads it round, unless the held way says that it cannot.
      const isHeld = s.hold !== null && s.hold.x === x && s.hold.y === y && s.hold.z === z;
      const hits = seconds < threat.seconds && !(isHeld && this.held?.pass?.room !== 0);
      if (hits) {
        if (seconds < this.danger) this.threatName = rockName(leg, i);
        this.danger = Math.min(this.danger, seconds);
        const near = 1 - seconds / threat.seconds;
        const blink = seconds < threat.urgent ? 0.65 + 0.35 * Math.sin(time * threat.blink) : 1;
        marks.hoop(x, y, -z, r.radius * 1.25, GAME_COLORS.loss, 2.2, (0.5 + 0.5 * near) * blink, {
          widthPx: threat.widthPx,
          billboard: true,
        });
        // Out of view it needs a sign most: the ring camera may look the other way.
        const at = onScreen(a.set(x, y, -z), this.camera, TUNING.edge, this.other);
        if (at.held) {
          const turn = Math.atan2(-at.x, at.y);
          const { edgePx } = threat;
          marks.screenGlyph(Glyph.Glow, at.x, at.y, edgePx * 2, GAME_COLORS.loss, 1.2, 0.6 * blink);
          marks.screenGlyph(Glyph.Arrow, at.x, at.y, edgePx, GAME_COLORS.loss, 3, blink, 0, turn);
          return;
        }
        a.set(x, y + r.radius * threat.lift, -z);
        marks.glyph(Glyph.Warning, a.x, a.y, a.z, 5, 18, threat.warnPx, GAME_COLORS.loss, 2, blink);
      }
      if (named || i >= label.count || away > label.look) return;
      named = true;
      this.sign(rockName(leg, i), SIGN.rock, x, y - r.radius, -z);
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
    const { marks, own, a, drift, rise } = this;
    const { path, push, nose } = TUNING;
    const { position: p, velocity: v, push: n } = pose;
    const { dotPx, ringPx, arrowPx, digitPx, beside, slowest, seconds } = TUNING.drift;
    const speed = v.length();
    const moving = speed > slowest;
    const hue = this.isLate ? NOSE : WHITE;
    const swings = this.sling(s, pose, camera, time);
    const { held } = this;
    const isHeld = s.hold !== null && held !== null;
    if ((swings && held && s.sling) || isHeld) {
      const colors = { way: hue, warns: NOSE, knot: KNOT };
      drawHeld(this.own, marks, held!, s.sling, camera, colors, (at) => {
        const seen = onScreen(at, camera, TUNING.edge, this.other);
        return seen.held ? null : seen;
      });
    }
    if (moving) {
      const steps = isHeld || (swings && held) ? 0 : path.ticks * path.between;
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        if (swings) {
          const angle = k * path.turn;
          a.copy(this.anchor)
            .addScaledVector(this.out, Math.cos(angle))
            .addScaledVector(this.along, Math.sin(angle));
        } else a.copy(p).addScaledVector(v, k * path.seconds);
        const between = swings ? path.swingPx : path.dotPx;
        const px = i % path.between === 0 ? path.tickPx : between;
        marks.glyph(
          Glyph.Dot,
          a.x,
          a.y,
          a.z,
          0,
          px,
          px,
          hue,
          1.4,
          (swings ? 1 : path.alpha) * (1 - 0.5 * k),
        );
      }
      const crosses = ring !== null && crossing(ring, p, v, seconds, a);
      if (!ring) a.copy(p).addScaledVector(v, seconds);
      slideOffPlate(onScreen(a, camera, TUNING.edge, drift), camera.aspect);
      if (drift.held) {
        const turn = Math.atan2(-drift.x, drift.y);
        marks.screenGlyph(Glyph.Arrow, drift.x, drift.y, arrowPx, hue, 1.8, 1, 0, turn);
      } else {
        marks.screenGlyph(Glyph.Circle, drift.x, drift.y, ringPx, hue, 1.4, 0.9);
        if (crosses) marks.screenGlyph(Glyph.Dot, drift.x, drift.y, dotPx, hue, 1.8, 1);
      }
      const x = drift.x + (drift.x > 0 && drift.held ? -beside : beside);
      marks.screenText(
        String(Math.round(speed)),
        x,
        drift.y,
        digitPx,
        this.isPaying ? NOSE : this.isLate || !this.isMisty(s, pose, speed) ? hue : MIST,
        1.4,
        0.9,
      );
    } else onScreen(p, camera, TUNING.edge, drift);

    // Without a front there is nothing to show until a push is held.
    if (!pose.aiming) return;
    for (let i = 1; i <= nose.dots; i++) {
      const reach = nose.from + ((nose.reach - nose.from) * i) / (nose.dots + 1);
      a.copy(p).addScaledVector(n, reach);
      own.glyph(Glyph.Dot, a.x, a.y, a.z, 0, nose.dotPx, nose.dotPx, NOSE, 1.6, 0.9);
    }
    const gain = s.thrusting ? 2.6 : 1.8;
    // On the screen the push acts along this, as the player sees it.
    const way = rise.copy(n).transformDirection(camera.matrixWorldInverse);
    const { x: hx, y: hy } = way;
    if (pose.gravity) {
      a.copy(p).addScaledVector(n, nose.reach);
      const turn = Math.atan2(-hx, hy);
      const px = nose.px;
      own.glyph(Glyph.Arrow, a.x, a.y, a.z, 0, px, px, NOSE, gain, 1, 0, turn);
    } else this.sight(ring, pose, camera, gain);
    if (this.hasPushMark && ring) this.pushMark(ring, s, pose, camera, time);
    if (!s.thrusting) return;

    for (let i = 0; i < push.dots; i++) {
      const k = (i / push.dots + time * push.runs) % 1;
      const x = drift.x + hx * k * push.reach;
      const y = drift.y + hy * k * push.reach;
      marks.screenGlyph(Glyph.Dot, x, y, push.px, NOSE, 1.8, 1 - k);
    }
  }

  /** The sign of the sling's knot where its line leaves the picture. True if the ship swings round it. */
  private sling(
    { sling }: FlightState,
    pose: FlightPose,
    camera: PerspectiveCamera,
    time: number,
  ): boolean {
    if (!sling && this.snap <= 0) return false;
    const { px, winds, gain, snap } = TUNING.knot;
    const { anchor, other, a } = this;
    // The one that parted stays where it was for its flash.
    if (sling) anchor.set(sling.x, sling.y, -sling.z);
    if (onScreen(anchor, camera, TUNING.edge, other).held) {
      leaves(pose.position, anchor, camera, TUNING.edge, a, other);
      const wide = sling ? px : px * (1 + (snap.wide - 1) * (1 - this.snap));
      const [color, alpha] = sling ? [KNOT, 1] : [NOSE, this.snap];
      this.own.screenGlyph(
        Glyph.Swirl,
        other.x,
        other.y,
        wide,
        color,
        gain,
        alpha,
        1,
        -time * winds,
      );
    }
    if (sling && this.isPlain) this.hook(pose, camera, other, time);
    return sling !== null && turnRound(anchor, pose, this.out, this.along);
  }

  /** Where the sling holds on: a large sign with its name, also at the edge of the picture, and the circle round it. */
  private hook(pose: FlightPose, camera: PerspectiveCamera, at: ScreenPoint, time: number): void {
    const { px, winds, gain } = TUNING.knot;
    const { big, name, inside, circle, circlePx, beat, beats } = TUNING.hook;
    const { anchor, own, a, side } = this;
    const spread = Math.tan((camera.fov * Math.PI) / 360);
    const wide = px * big * (1 + beat * Math.sin(time * beats));
    own.screenGlyph(Glyph.Swirl, at.x, at.y, wide, KNOT, gain, 1, 1, -time * winds);
    own.screenGlyph(Glyph.Circle, at.x, at.y, wide * 1.3, KNOT, gain, 1);
    // Out of view the name stands on the line, a little way in from the edge.
    const isOut = onScreen(anchor, camera, TUNING.edge, this.other).held;
    if (isOut) a.lerp(pose.position, inside);
    else a.copy(anchor);
    this.labels.add('HOOK', SIGN.fuel, a.x, a.y, a.z, spread, 1, name);
    if (!turnRound(anchor, pose, this.out, this.along)) return;
    side.crossVectors(this.out, this.along).normalize();
    own.hoop(anchor.x, anchor.y, anchor.z, this.out.length(), KNOT, 1.4, circle, {
      ...{ widthPx: circlePx, normal: side },
    });
  }

  private outline({ x, y, z, radius, isHeld }: Picked, { position: eye }: PerspectiveCamera): void {
    const { wide, gain, faint, clear, widthPx, nearest } = TUNING.pick;
    const away = Math.hypot(x - eye.x, y - eye.y, -z - eye.z) / radius;
    if (away < nearest) return;
    // A ball looks wider than its middle is from near by.
    const seen = (radius * away) / Math.sqrt(away * away - 1);
    this.own.hoop(x, y, -z, seen * wide, KNOT, gain, isHeld ? clear : faint, {
      ...{ widthPx, billboard: true },
    });
  }

  /** The landing alone, without the other meters. */
  private plainLanding(pose: FlightPose, camera: PerspectiveCamera): void {
    if (!this.landing) return;
    const at = onScreen(pose.position, camera, TUNING.edge, this.other);
    if (!at.held) this.land(this.landing, pose, at.x, at.y, 1);
  }

  /** The engine pushes, and the mist lets the ship get no faster. */
  private isMisty(s: FlightState, { position: p }: FlightPose, speed: number): boolean {
    const { thick, rate, least } = TUNING.held;
    if (!s.thrusting || speed < least || Math.abs(this.rate) > rate) return false;
    return mistThere(this.mist, p.x, p.y, -p.z) >= thick;
  }

  /** Brackets that the sight has to go into: on the far side of the ring from the drift. */
  private pushMark(
    ring: FlightLeg['gates'][number],
    s: FlightState,
    pose: FlightPose,
    camera: PerspectiveCamera,
    time: number,
  ): void {
    const { marks, a, rise, other } = this;
    const { speed, px, glow, arrowPx, least, beats } = TUNING.pushMark;
    const [x, y, z] = momentum.pushTo(ring, s, speed);
    if (Math.hypot(x, y, z) < least) return;
    crossing(ring, pose.position, rise.set(x, y, -z), TUNING.drift.seconds, a);
    const at = onScreen(a, camera, TUNING.edge, other);
    const beat = 0.75 + 0.25 * Math.sin(time * beats);
    if (at.held) {
      const turn = Math.atan2(-at.x, at.y);
      marks.screenGlyph(Glyph.Arrow, at.x, at.y, arrowPx, NOSE, 2.2, beat, 0, turn);
      return;
    }
    marks.screenGlyph(Glyph.Glow, at.x, at.y, px * glow, NOSE, 1, 0.4 * beat);
    marks.screenGlyph(Glyph.Reticle, at.x, at.y, px, NOSE, 2.4, 1, 0);
  }

  /** Where the nose points, at the distance of the drift's marker, with a tick on the roof's side for the roll. */
  private sight(
    ring: FlightLeg['gates'][number] | null,
    pose: FlightPose,
    camera: PerspectiveCamera,
    gain: number,
  ): void {
    const { own, a, rise, other } = this;
    const { px, linePx, arrowPx, rest, roof } = TUNING.nose;
    const { seconds, slowest } = TUNING.drift;
    const speed = pose.velocity.length();
    const way = rise.copy(pose.nose).multiplyScalar(speed > slowest ? speed : rest);
    if (!ring) a.copy(pose.position).addScaledVector(way, seconds);
    else crossing(ring, pose.position, way, seconds, a);
    const { x, y, held } = onScreen(a, camera, TUNING.edge, other);
    if (held) {
      own.screenGlyph(Glyph.Arrow, x, y, arrowPx, NOSE, gain, 1, 0, Math.atan2(-x, y));
      return;
    }
    own.screenGlyph(Glyph.Circle, x, y, px, NOSE, gain, 1, linePx);
    rise.copy(pose.up).transformDirection(camera.matrixWorldInverse);
    for (let i = 0; i < roof.dots; i++) {
      const far = roof.from + ((roof.to - roof.from) * i) / (roof.dots - 1);
      own.screenGlyph(Glyph.Dot, x + rise.x * far, y + rise.y * far, roof.px, NOSE, gain, 1);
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
    if (this.landing) this.land(this.landing, pose, at.x, at.y, k);
    // Where a ship arrives without boosts, empty places for them would promise some.
    const { tuning } = s as Partial<momentum.Flight>;
    const places = tuning?.startCharges === 0 && s.boostCharges === 0 ? 0 : maxCharges;
    for (let i = 0; i < places; i++) {
      const x = at.x + (i - (maxCharges - 1) / 2) * pips.gap * k;
      marks.screenGlyph(Glyph.Circle, x, at.y - pips.drop * k, pips.ringPx, BOOST, 1.2, 0.6);
      if (i < s.boostCharges)
        marks.screenGlyph(Glyph.Dot, x, at.y - pips.drop * k, pips.px, BOOST, 2, 1);
    }
  }

  private land(to: Landing, pose: FlightPose, x: number, y: number, k: number): void {
    const { landing, fuel } = TUNING;
    const { px, gain, alpha, least, seconds, digits, arrow } = landing;
    const { own: marks } = this;
    const color = LANDING[to.kind];
    const midY = y - fuel.drop * k;
    const near = 1 - Math.min(1, Math.max(0, to.seconds / seconds));
    marks.screenGlyph(Glyph.Arc, x, midY, px * k, color, gain, alpha, least + (1 - least) * near);
    const speed = String(Math.round(to.closing));
    marks.screenText(speed, x + digits.x * k, midY + digits.y * k, digits.px, color, gain, alpha);
    if (to.kind !== 'aside') return;
    const { side, turn } = bellyTurn(pose, to.normal);
    if (side === 0)
      marks.screenGlyph(
        ...([Glyph.Arrow, x + arrow.x * k, midY + arrow.y * k, arrow.px] as const),
        ...([color, arrow.gain, 1, 0, turn] as const),
      );
    // Round the end of the arc, the way that the ship has to roll.
    else marks.screenGlyph(Glyph.Bend, x, midY, px * k, color, arrow.gain, 1, side);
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
