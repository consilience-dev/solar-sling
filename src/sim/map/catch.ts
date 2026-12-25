import { clamp, cos, PI, sin } from '@/core/dmath';
import {
  type Dir,
  faceShip,
  foldKeel,
  pushShip,
  type ShipEvent,
  type ShipInput,
  STEP_SECONDS,
  type Tell,
} from '../flight/index';
import { isInBowl, type Spot, spotIn } from './bowl';
import { hazeAt, speedInHaze } from './fed-star';
import { type Hold, letGo } from './hold';
import type { Visitor, Whirlpool } from './types';

/**
 * The true catch, by the physics thread's sheet. In the bowl of a magnetic star, in the plane of its whirlpool, the line
 * of the sling hangs toward the star in a half circle and comes back up to its knot in the haze behind. It carries a
 * current, and the star's field pushes on it: toward the star and never away. So the star bends the way of a ship round
 * itself, and cannot bend one off its face. The line ploughs the haze, and that drag is the price: it takes speed.
 */
const TUNING = {
  /** The push on a ship of 100 t, cu/s², of a million amperes in a tesla for each cu that the line hangs. */
  perAmp: 10,
  /** The most current that the line carries, million amperes. */
  amps: 2.4,
  /** How long the line is, cu. As a half circle it hangs that over pi, or no deeper than the face lets it. */
  line: 120,
  /** With less than this the current is reckoned as with this, cu. */
  shallow: 1,
  /** So far off the plane it still holds, cu. A rough number of the brief. */
  high: 20,
  /** Off the plane the field pulls the ship back with so many times the push for the share that it is off. */
  back: 3,
  /**
   * The drag of the line for its push: so much, times the speed over that of the waves along the field. Those go at
   * `wave` cu/s in one tesla and gas of a millionth of a kg per cubic metre, and never faster than light.
   */
  drag: 0.45,
  wave: 35.7,
  light: 12_000,
  /** The knot: its width, cu, and the thinnest gas that it can grip in for a push, at a speed and a width of 1. */
  knot: { wide: 4, least: 6.4e-9 },
  /** How firmly the computer keeps to the speed in or out that it wants, and that one to the circle, 1/s. */
  trim: 4,
  keeps: 2,
  /** How fast the stick moves the circle, cu/s. */
  climb: 110,
  /** How fast the way comes round to a lower circle that is asked for on the way in, 1/s, and what is near enough, cu. */
  bends: 5,
  near: 2,
  /** A press so long before the ship is over the bowl waits for it, s. Earlier it throws the sling. */
  early: 1,
  /** The lowest circle that the line can carry is looked for in steps of so many cu, with this much of it to spare. */
  low: { step: 4, spare: 1.03 },
  /** A ship is told that it slides from so far below the lowest circle, cu. */
  slides: 4,
  /** With the stick held right over the nose leaves the way by so much, degrees: the engine then lifts or sinks the ship. */
  lean: 70,
  /** How fast the ship comes round to its way, level with the plane, 1/s. */
  turns: 12,
  /**
   * In the hold the stick leans the nose, and after it the same stick turns the ship. One that is still held then does
   * nothing for so long, and all of it so long after that, s, unless it goes back to its middle first: within this share.
   */
  eases: { wait: 0.2, grows: 0.4, middle: 0.1 },
};

/** A push that leans farther off the star than 60 degrees is reckoned as one that leans so far. */
const LEAST_SHARE = cos(PI / 3);
const DEEPEST = TUNING.line / PI;

/** What a ship has to do with the star, from where it is and how it flies. */
interface Seen extends Spot {
  speed: number;
  way: Dir;
  /** Away from the star, cu/s. */
  rises: number;
  /** Square to the way, in the plane, on the side of the star, and the share of it that points at the star. */
  toward: Dir;
  share: number;
  /** What a circle here takes beyond the star's own pull, cu/s². */
  needed: number;
  /** How near the star its way comes with hands off, cu from the axis. */
  pass: number;
}

const fieldAt = ({ tesla, radius }: Whirlpool, wide: number): number => {
  const near = radius / wide;
  return (tesla / 2) * near * near * near;
};

const bowAt = ({ radius }: Whirlpool, wide: number): number => clamp(wide - radius, 0, DEEPEST);

/** The most push so far from the axis, cu/s²: what the line stands, or what its current gives. */
const mostAt = (w: Whirlpool, wide: number, strength: number): number =>
  Math.min(strength, TUNING.perAmp * TUNING.amps * fieldAt(w, wide) * bowAt(w, wide));

function seen(s: Visitor, w: Whirlpool): Seen {
  const spot = spotIn(w, s);
  const { wide, out } = spot;
  const n = w.normal;
  const v: Dir = [s.vx, s.vy, s.vz];
  const speed = Math.sqrt(dot(v, v)) || 1;
  const lifts = dot(v, n);
  const level: Dir = [v[0] - lifts * n[0], v[1] - lifts * n[1], v[2] - lifts * n[2]];
  const flat = Math.sqrt(dot(level, level)) || 1;
  const rises = dot(level, out);
  const lean = rises / flat;
  const share = Math.sqrt(Math.max(0, 1 - lean * lean));
  const toward: Dir = [0, 0, 0];
  // Straight at the star or away from it there is no side.
  if (share > 0)
    for (let i = 0; i < 3; i++) toward[i] = ((level[i]! / flat) * lean - out[i]!) / share;
  const round = flat * share;
  // The nearest place of a way that only the star bends: its turning momentum and its energy stay.
  const turn = round * wide;
  const { mass } = w;
  const energy = flat * flat - (2 * mass) / wide;
  const root = Math.sqrt(Math.max(0, mass * mass + energy * turn * turn));
  return {
    ...{ ...spot, speed, rises, toward, share },
    way: [v[0] / speed, v[1] / speed, v[2] / speed],
    needed: (round * round) / wide - mass / (wide * wide),
    pass: rises < 0 ? (turn * turn) / (mass + root) : wide,
  };
}

/** The outermost circle: a bow's depth inside the rim. */
const outermost = ({ rim }: Whirlpool): number => rim - DEEPEST;

const isInGroove = (w: Whirlpool, { high, wide }: Spot): boolean =>
  Math.abs(high) <= TUNING.high && wide > w.radius && wide <= outermost(w);

/** Whether the way of a ship ends on the face, hands off. */
const isDiving = (s: Visitor, w: Whirlpool, { pass, rises }: Seen): boolean =>
  rises < 0 && pass <= w.radius + s.tuning.radius;

const canHold = (s: Visitor, w: Whirlpool, now: Seen): boolean =>
  now.speed >= s.tuning.slingLeast && isInGroove(w, now) && !isDiving(s, w, now);

/** Whether a press waits here for the star: over the bowl, or just before it on the way in, also over its dome. */
function isAtBowl(w: Whirlpool, now: Seen): boolean {
  const lifts = dot(now.way, w.normal) * now.speed;
  if (now.wide <= w.rim)
    return (
      isInBowl(w, now) ||
      (now.high * lifts < 0 && Math.abs(now.high) < Math.abs(lifts) * TUNING.early)
    );
  const left = now.wide - w.rim;
  return now.rises < 0 && left < -now.rises * TUNING.early && now.pass < outermost(w);
}

/** What keeps the star from taking hold of a ship over its bowl: it is not level with the plane yet, or on its way into the face. */
export function waitsFor(s: Visitor): 'plane' | 'face' | null {
  const { whirlpool: w } = s.leg;
  if (!w) return null;
  const now = seen(s, w);
  if (isDiving(s, w, now)) return 'face';
  return Math.abs(now.high) > TUNING.high ? 'plane' : null;
}

/** Whether a press now would take hold of the star at once. */
export const isInReach = (s: Visitor): boolean => {
  const { whirlpool: w } = s.leg;
  return w !== undefined && canHold(s, w, seen(s, w));
};

/** Why a hold ended that nobody let go of. */
export const endOf = ({ high }: Readonly<Hold>): 'high' | 'far' =>
  Math.abs(high ?? 0) > TUNING.high ? 'high' : 'far';

/**
 * Takes hold of the star while the button is down, as soon as the ship is in the groove, and lets go with it. Returns
 * what is left of the hands: once it is held the stick moves the circle in and out, and leans the nose off the plane.
 */
export function gripGroove(
  s: Visitor,
  w: Whirlpool,
  input: ShipInput,
  tell: Tell<ShipEvent>,
): ShipInput {
  const { sling = false } = input;
  const isPressed = sling && !s.holdWasDown;
  s.holdWasDown = sling;
  if (!sling) {
    if (s.hold) letGo(s, 'release', tell);
    s.holdSpent = s.holdWaits = false;
    return eased(s, input);
  }
  const now = seen(s, w);
  if (isPressed && !s.sling && isAtBowl(w, now)) s.holdWaits = s.holdSpent = true;
  if (s.holdWaits && !isAtBowl(w, now)) s.holdWaits = false;
  if (s.holdWaits && canHold(s, w, now)) {
    s.holdWaits = false;
    const isComing = now.rises < 0;
    s.hold = {
      ...{ x: w.x, y: w.y, z: w.z, radius: w.radius, axis: [...w.normal] },
      ...{ wide: now.pass, isComing, side: null, dive: 0 },
      ...{ pull: 0, most: 0, bow: 0, amps: 0, cost: 0, slows: 0, isSliding: false },
      ...{ toward: [...now.toward], tilt: 0, high: now.high },
    };
    s.slings += 1;
    tell({ type: 'sling', x: w.x, y: w.y, z: w.z });
  }
  if (s.hold && input.dodge && !s.dodgeWasDown) letGo(s, 'dodge', tell);
  if (s.hold) foldKeel(s, 2 * STEP_SECONDS);
  // One press is one throw: after the hold has ended the line stays in until the button is up.
  if (!s.holdSpent) return eased(s, input);
  if (s.hold) return { ...input, sling: false, pitch: 0, yaw: 0 };
  return { ...eased(s, input), sling: false };
}

/** The hands just after a hold: a stick that is still where it led the ship turns it little by little. */
function eased(s: Visitor, input: ShipInput): ShipInput {
  const left = s.stickEases ?? 0;
  if (left <= 0) return input;
  const { wait, grows, middle } = TUNING.eases;
  const { pitch, yaw, dodge } = input;
  const isMiddle = Math.abs(pitch) < middle && Math.abs(yaw) < middle;
  s.stickEases = isMiddle || dodge ? 0 : left - STEP_SECONDS;
  if (s.stickEases <= 0) return input;
  const share = clamp(1 - left / grows, 0, 1);
  return left > wait + grows ? input : { ...input, pitch: pitch * share, yaw: yaw * share };
}

/** What a groove does with a ship that is let into it so far off the plane, cu, and moves off it so fast, cu/s: how far off it bobs, cu. */
export function bobOf(s: Visitor, high: number, lifts: number): number {
  const { whirlpool: w } = s.leg;
  if (!w) return Math.abs(high);
  const now = seen(s, w);
  const { pass, speed } = now;
  const needed = (speed * speed) / pass - w.mass / (pass * pass);
  const push = Math.min(needed, mostAt(w, pass, s.tuning.slingPull));
  const back = (TUNING.back * push) / pass;
  return back > 0 ? Math.sqrt(high * high + (lifts * lifts) / back) : Number.POSITIVE_INFINITY;
}

/** So far off the plane the star holds a ship, cu. */
export const GROOVE_HIGH = TUNING.high;

/**
 * How far from the axis the lowest circle is that the line can carry at this speed, cu, or null when there is none. The
 * star's own pull makes the ship faster on the way down there and slower on the way up.
 */
function lowestOf(w: Whirlpool, { speed, wide }: Seen, strength: number): number | null {
  const { step, spare } = TUNING.low;
  const over = (at: number): number => {
    const fast = speed * speed + 2 * w.mass * (1 / at - 1 / wide);
    return mostAt(w, at, strength) - spare * (fast / at - w.mass / (at * at));
  };
  let before = over(w.radius);
  if (before >= 0) return w.radius;
  for (let at = w.radius + step; at <= outermost(w); at += step) {
    const now = over(at);
    if (now >= 0) return at - (step * now) / (now - before);
    before = now;
  }
  return null;
}

/** What the line takes of the speed for its push, cu/s²: its two legs plough the haze, and so does the knot. `speed` is that through it. */
export function slowsAt(w: Whirlpool, wide: number, speed: number, push: number): number {
  if (push <= 0) return 0;
  const { drag, wave, light, knot } = TUNING;
  const haze = hazeAt(w, wide);
  const millionths = haze * 1e6;
  const free = (wave * fieldAt(w, wide)) / Math.sqrt(millionths);
  const waves = light / Math.sqrt(1 + (light / free) * (light / free));
  const least = (knot.least * push) / (speed * speed * knot.wide * knot.wide);
  return push * ((drag * speed) / waves + least / (2 * haze));
}

/** What the star does to the way in this step, last of all pushes. */
export function roundBowl(
  s: Visitor,
  w: Whirlpool,
  { pitch, yaw, roll }: ShipInput,
  tell: Tell<ShipEvent>,
  dt: number,
): void {
  const { hold } = s;
  if (!hold) return;
  const now = seen(s, w);
  const { high, wide, out, way, speed, rises, toward, share, needed, pass } = now;
  hold.high = high;
  hold.tilt = high / Math.sqrt(high * high + wide * wide);
  if (!isInGroove(w, now)) {
    letGo(s, 'parted', tell);
    return;
  }
  const { trim, keeps, climb, bends, near, slides, back, lean, turns } = TUNING;
  const strength = s.tuning.slingPull;
  const n = w.normal;
  // The stick as the pilot sees it, however the ship is rolled: toward the star or away from it, and off the plane.
  const hand: Dir = [0, 0, 0];
  for (let i = 0; i < 3; i++) hand[i] = pitch * s.up[i]! + yaw * s.right[i]!;
  const outward = clamp(dot(hand, out), -1, 1);
  const upward = clamp(dot(hand, n), -1, 1);
  let asks = outward * climb;
  const lowest = lowestOf(w, now, strength);
  let wanted: number;
  if (hold.isComing && rises >= 0) {
    hold.isComing = false;
    hold.wide = wide;
  }
  if (hold.isComing) {
    // Hands off it only waits for the nearest place of the way. A stick held in bends the way to a lower one.
    if (asks < 0) hold.wide = Math.min(hold.wide, pass) + asks * dt;
    else if (asks > 0 || hold.wide > pass - near) hold.wide = pass;
    const down = Math.sqrt(Math.max(1, wide * wide - pass * pass));
    wanted = (speed * bends * (pass - hold.wide)) / down;
  } else {
    hold.wide += asks * dt;
    // It rests there from then on, also when the haze has slowed the ship. Lower is the pilot's to ask for.
    if (lowest !== null && hold.wide < lowest) {
      hold.wide = lowest;
      asks = Math.max(0, asks);
    }
    wanted = needed + trim * (rises - asks - clamp(keeps * (hold.wide - wide), -climb, climb));
  }
  hold.isSliding = !hold.isComing && (lowest === null || wide < lowest - slides);
  const most = mostAt(w, wide, strength);
  const force = clamp(wanted / Math.max(LEAST_SHARE, share), 0, most);
  hold.pull = force;
  hold.most = most;
  hold.toward = [...toward];
  hold.bow = bowAt(w, wide);
  hold.amps = force / (TUNING.perAmp * fieldAt(w, wide) * Math.max(hold.bow, TUNING.shallow));
  hold.slows = slowsAt(w, wide, speedInHaze(w, now, [s.vx, s.vy, s.vz]), force);
  s.slingSeconds += dt;
  s.stickEases = TUNING.eases.wait + TUNING.eases.grows;
  const level = (back * force * high) / wide;
  const left = Math.max(0, speed - hold.slows * dt);
  pushShip(s, (v) => {
    const before = Math.sqrt(dot(v, v));
    for (let i = 0; i < 3; i++) v[i] = v[i]! + (toward[i]! * force - n[i]! * level) * dt;
    // A field does no work. Only the drag takes speed.
    const kept = (before * left) / (speed * (Math.sqrt(dot(v, v)) || 1));
    for (let i = 0; i < 3; i++) v[i] = v[i]! * kept;
  });
  // The nose leads as far as it would lag. The stick leans it off the plane, and away from the star on the way in, for the
  // engine to push there. The roof settles square to the plane, on the side where it is.
  const leads = force / speed / turns;
  const full = (lean * PI) / 180;
  const aside = upward * full;
  const up = hold.isComing ? Math.max(0, outward) * full : 0;
  const ahead = cos(aside) * cos(up);
  const nose: Dir = [0, 0, 0];
  for (let i = 0; i < 3; i++)
    nose[i] =
      way[i]! * ahead + toward[i]! * leads + n[i]! * sin(aside) + out[i]! * sin(up) * cos(aside);
  const side = dot(s.up, n) < 0 ? -1 : 1;
  const roof: Dir = [n[0] * side, n[1] * side, n[2] * side];
  faceShip(s, nose, roll === 0 ? roof : null, Math.min(1, turns * dt));
}

/** Without gas there is nothing for the sling to grip: beside such a whirlpool a press in clear space throws nothing. */
export function needGas(s: Visitor, input: ShipInput, tell: Tell<ShipEvent>): ShipInput {
  const isPressed = input.sling && !s.slingWasDown && !s.sling;
  if (!isPressed || s.mist > 0) return input;
  s.slingWasDown = true;
  tell({ type: 'slingNo', why: 'thin' });
  return input;
}

const dot = (a: Readonly<Dir>, b: Readonly<Dir>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
