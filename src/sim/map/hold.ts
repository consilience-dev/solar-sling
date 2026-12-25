import { clamp, cos, PI, sin } from '@/core/dmath';
import {
  type Dir,
  faceShip,
  foldKeel,
  type Point,
  pushShip,
  type ShipEvent,
  type ShipInput,
  STEP_SECONDS,
  type Tell,
} from '../flight/index';
import { isGateOpen } from './gate';
import type { MapTuning, Visitor, WorldMap } from './types';
import { addPull } from './world';

/**
 * The hold: beside a star with a magnetic field the line of the sling hangs from the ship toward the star in a half
 * circle, comes back up to its knot in the gas behind, and carries a current, which returns through the gas. The field
 * pushes sideways on it. That turns the way of the ship round the star and
 * never changes its speed. `MapTuning.starField` switches it on. In the race it is off.
 */
const TUNING = {
  /** The push on a ship of 100 t, cu/s², of a million amperes in a tesla for each cu that the line hangs. */
  perAmp: 10,
  /** How long the line is, cu. As a half circle it hangs that over pi, or no deeper than the face lets it. */
  line: 120,
  /** With less than this the price and the current are reckoned as with this, cu: nothing is held there. */
  shallow: 1,
  /** The magnetic latitude beyond which it lets go, degrees: over the poles nothing points at the star. */
  tilt: 27,
  /** Farther from the face than this there is no gas for the current to return through, cu. */
  reach: 450,
  /** No throw where the field gives less than this share of what the circle takes. */
  least: 0.6,
  /**
   * How firmly the computer keeps to the speed in or out that it wants, and that one to the circle, 1/s, and how fast
   * the stick moves the circle, cu/s.
   */
  trim: 4,
  keeps: 2,
  climb: 110,
  /**
   * A press so many seconds before the ship gets into reach, straight on, waits for the star. The way has to pass within
   * this share of the reach.
   */
  early: { seconds: 1, share: 0.8 },
  /** A ship that would pass the middle nearer than this has chosen no side, cu, and is bent off toward the goal. */
  open: 100,
  /** What the computer aims to have between hull and face for a ship that was aimed just inside the edge, cu. */
  graze: 6,
  /** The lowest circle that the line can carry is looked for in steps of so many cu, with this much of it to spare. */
  low: { step: 4, spare: 1.03 },
  /** The gas is at least this thick for the price, although the map draws none so near the face. */
  thin: 0.3,
  /** How fast the ship comes round to its way with the star under it, 1/s. */
  turns: 12,
};

/** A push that leans farther off the star than 60 degrees is reckoned as one that leans so far. */
const LEAST_SHARE = cos(PI / 3);

/** The hold of a ship on a star. */
export interface Hold extends Point {
  /** Of the star, cu. */
  radius: number;
  /** Unit vector along its magnetic axis. */
  axis: Dir;
  /** How far from the middle of the star the circle is, cu: where the ship would have passed, and the stick moves it. */
  wide: number;
  /** The ship has not reached the circle yet, and goes straight to its side. */
  isComing: boolean;
  /**
   * For a ship that is on its way into the face: the side of the way that the star shall come to lie on. The line bends
   * it off with no more than it can give, and where that is not enough the ship hits. Null for one that would pass.
   */
  side: Dir | null;
  /** How deep into the face it was aimed when it was gripped, 0 at the edge to 1 at the middle. It is bent off as hard, or as
   * hard as it takes to get clear. */
  dive: number;
  /** The push now, cu/s²: toward the star above 0. And the most that field and line can give there. */
  pull: number;
  most: number;
  /** It cannot be held so low at this speed, and slides out. */
  isSliding: boolean;
  /** Which way the push goes above 0, square to the ship's way. The line hangs to the side that it pulls to. */
  toward: Dir;
  /** How deep it hangs there, cu. Close to the face it has no room for more. */
  bow: number;
  /** The current in it now, million amperes. */
  amps: number;
  /** The charge that it takes now, 1/s. */
  cost: number;
  /** Magnetic latitude of the ship, as a sine. */
  tilt: number;
  /** In the bowl of a fed star: how high over the plane the ship is, cu, and the speed that the hold takes, cu/s². */
  high?: number;
  slows?: number;
}

type Star = Pick<Hold, 'x' | 'y' | 'z' | 'radius' | 'axis'>;

/** The star that ships charge at, with its axis square to the whirlpool round it. None on a map without either. */
function starOf({ gates, mist }: WorldMap): Star | null {
  const star = gates.find(({ light }) => light);
  const disc = mist?.find((m) => star && m.disc && isAt(m.disc, star))?.disc;
  if (!star || !disc) return null;
  const { x, y, z, radius } = star;
  return { x, y, z, radius, axis: [...disc.normal] };
}

const isAt = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y && a.z === b.z;

/** The field at a place, T. At the magnetic equator it is half that over the pole. */
function fieldAt({ axis, radius }: Star, out: Readonly<Dir>, far: number, polar: number): Dir {
  const near = radius / far;
  const half = (polar / 2) * near * near * near;
  const along = 3 * dot(axis, out);
  return [
    half * (along * out[0] - axis[0]),
    half * (along * out[1] - axis[1]),
    half * (along * out[2] - axis[2]),
  ];
}

/** The most push, cu/s²: what the line stands, as the sling, or what its current gives in so many tesla. */
const mostOf = ({ tuning }: Visitor, tesla: number, bow: number): number =>
  Math.min(tuning.slingPull, TUNING.perAmp * (tuning.starAmps ?? 0) * tesla * bow);

/** How deep the line can hang to a side of the ship, cu: as far as it is long, or to the face where that is in the way. */
function bowOf(r: Readonly<Dir>, side: Readonly<Dir>, sign: number, radius: number): number {
  const most = TUNING.line / PI;
  const along = sign * dot(r, side);
  const inside = along * along - (dot(r, r) - radius * radius);
  if (along >= 0 || inside < 0) return most;
  return clamp(-along - Math.sqrt(inside), 0, most);
}

/** Where the ship is from a star, and what field and line can do for it there. */
function seen(s: Visitor, star: Star) {
  const r: Dir = [s.x - star.x, s.y - star.y, s.z - star.z];
  const far = Math.sqrt(dot(r, r));
  const out: Dir = [r[0] / far, r[1] / far, r[2] / far];
  const speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy + s.vz * s.vz);
  const way: Dir = [s.vx / speed, s.vy / speed, s.vz / speed];
  const field = fieldAt(star, out, far, s.tuning.starField ?? 0);
  // Square to the way and to the field, on the side of the star.
  const push = cross(way, field);
  const square = Math.sqrt(dot(push, push));
  const side = dot(push, out) > 0 ? -1 / square : 1 / square;
  for (let i = 0; i < 3; i++) push[i] = push[i]! * side;
  const falls: Dir = [0, 0, 0];
  for (const pull of s.leg.pulls ?? []) addPull(pull, s, falls, s.t);
  const rises = speed * dot(way, out);
  // A ship on its way into the face is bent off it, and any other is held toward the star.
  const past = far * Math.sqrt(Math.max(0, 1 - (rises / speed) * (rises / speed)));
  const isDive = rises < 0 && past <= star.radius + s.tuning.radius;
  const bow = bowOf(r, push, isDive ? -1 : 1, star.radius);
  return {
    ...{ far, out, way, speed, r, push, square, rises, bow, past, isDive },
    /** Toward the star, cu/s²: what a circle takes here beyond the star's own pull, and that pull, below 0. */
    needed: (speed * speed - rises * rises) / far + dot(falls, out),
    falls: dot(falls, out),
    tilt: dot(star.axis, out),
  };
}

/**
 * The push, cu/s², of the widest circle that clears the face of a star at `far` cu, for a ship on its way into it whose
 * way passes the middle at `aside`, above 0 on the side that it is bent to.
 */
function bendClear(
  { tuning }: Visitor,
  { radius }: Star,
  far: number,
  speed: number,
  aside: number,
): number {
  const edge = radius + tuning.radius + TUNING.graze;
  return (2 * speed * speed * (edge - aside)) / Math.max(1, far * far - edge * edge);
}

/**
 * How far from the middle of the star the lowest circle is that the line can carry at this speed, cu, or null when there
 * is none in reach. The field falls with the cube of the distance, and the star's own pull with the square.
 */
function lowestOf(
  s: Visitor,
  { far, speed, square, falls, out, push }: ReturnType<typeof seen>,
  { radius }: Star,
): number | null {
  const { step, spare } = TUNING.low;
  const share = Math.max(LEAST_SHARE, Math.abs(dot(push, out)));
  const over = (at: number): number => {
    const near = far / at;
    const most = mostOf(s, square * near * near * near, clamp(at - radius, 0, TUNING.line / PI));
    // On the way down there the star's pull makes it faster, and slower on the way up.
    const fast = speed * speed - 2 * falls * far * (near - 1);
    return share * most - spare * (fast / at + falls * near * near);
  };
  let before = over(radius);
  if (before >= 0) return radius;
  for (let at = radius + step; at <= radius + TUNING.reach; at += step) {
    const now = over(at);
    if (now >= 0) return at - (step * now) / (now - before);
    before = now;
  }
  return null;
}

/** Whether a press now would take hold of the star, for a pilot of the computer's too. */
export const holdable = (s: Visitor): boolean => grips(s, false);

/** The same, or with `isRoomy` for a line that has the room to hang as deep as it can. */
function grips(s: Visitor, isRoomy: boolean): boolean {
  if (!s.tuning.starField) return false;
  const star = starOf(s.leg);
  if (!star) return false;
  const { far, speed, needed, square, bow, tilt } = seen(s, star);
  const most = mostOf(s, square, isRoomy ? TUNING.line / PI : bow);
  return (
    speed >= s.tuning.slingLeast &&
    far - star.radius <= TUNING.reach &&
    Math.abs(tilt) < sin((TUNING.tilt * PI) / 180) &&
    most >= TUNING.least * needed
  );
}

/** Whether the ship, straight on, is about to come where it can hold the star: a press then waits for that. */
function isNearly(s: Visitor): boolean {
  if (!s.tuning.starField) return false;
  const star = starOf(s.leg);
  if (!star) return false;
  const { far, way, out, speed, rises } = seen(s, star);
  if (rises >= 0 || speed < s.tuning.slingLeast) return false;
  const { early, reach, tilt } = TUNING;
  const down = -far * dot(way, out);
  const aside = Math.sqrt(Math.max(0, far * far - down * down));
  if (aside > star.radius + reach * early.share) return false;
  const edge = star.radius + reach;
  // How far it still has to go to the edge of the reach, and where that is.
  const left = Math.max(0, down - Math.sqrt(edge * edge - aside * aside));
  if (left > early.seconds * speed) return false;
  const high = far * dot(star.axis, out) + left * dot(star.axis, way);
  return Math.abs(high) < edge * sin((tilt * PI) / 180);
}

/** Whether the star is ahead and can be held, and the ship still has something to get there: when to tell a pilot. */
export function isStarAhead(s: Visitor): boolean {
  if (s.hold || s.sling || isGateOpen(s) || !holdable(s)) return false;
  return seen(s, starOf(s.leg)!).rises < 0;
}

/**
 * Takes hold on a fresh press of the sling beside the star, and lets go with it. Returns what is left of the hands for
 * the ship: a held ship is turned by the line, and the stick moves the circle in and out in place of the nose.
 */
export function gripStar(s: Visitor, input: ShipInput, tell: Tell<ShipEvent>): ShipInput {
  if (!s.tuning.starField) return input;
  const { sling = false } = input;
  const isPressed = sling && !s.holdWasDown;
  s.holdWasDown = sling;
  if (!sling) {
    if (s.hold) letGo(s, 'release', tell);
    s.holdSpent = s.holdWaits = false;
    return input;
  }
  // So close to the face that the line has no room, it waits for that too. A sling would be thrown into the star.
  const isSoon = (isPressed || s.holdWaits) && (isNearly(s) || grips(s, true));
  if (isPressed && !s.sling && !holdable(s) && isSoon) s.holdWaits = s.holdSpent = true;
  if (s.holdWaits && !isSoon) s.holdWaits = false;
  if ((isPressed || s.holdWaits) && !s.sling && holdable(s)) {
    s.holdWaits = false;
    const star = starOf(s.leg)!;
    const { far, rises, speed, push, past, isDive } = seen(s, star);
    const isComing = rises < 0;
    const wide = isComing ? past : far;
    const { x, y, z } = s.leg.destination;
    // The gate is on the side to which the line then turns the way. Not where the line cannot bend it clear any more.
    const goal: Dir = [x - star.x, y - star.y, z - star.z];
    // What there is for that is what the line can do where it just has the room to hang.
    const bow = TUNING.line / PI;
    const near = star.radius / (star.radius + bow);
    const able = mostOf(s, ((s.tuning.starField ?? 0) / 2) * near * near * near, bow);
    const isFree = wide < TUNING.open && bendClear(s, star, far, speed, -wide) < able;
    const turn = isFree && dot(push, goal) < 0 ? -1 : 1;
    s.hold = {
      ...star,
      dive: turn < 0 ? 1 : isDive ? 1 - wide / (star.radius + s.tuning.radius) : 0,
      side: isDive ? [push[0] * turn, push[1] * turn, push[2] * turn] : null,
      wide,
      isComing: isComing && far > wide,
      pull: 0,
      most: 0,
      bow: 0,
      isSliding: false,
      toward: [...push],
      amps: 0,
      cost: 0,
      tilt: 0,
    };
    s.holdSpent = true;
    s.slings += 1;
    tell({ type: 'sling', x: s.hold.x, y: s.hold.y, z: s.hold.z });
  }
  if (s.hold && input.dodge && !s.dodgeWasDown) letGo(s, 'dodge', tell);
  if (s.hold) foldKeel(s, 2 * STEP_SECONDS);
  // One press is one throw: after the hold has ended the line stays in until the button is up.
  if (!s.holdSpent) return input;
  return s.hold ? { ...input, sling: false, pitch: 0, yaw: 0 } : { ...input, sling: false };
}

/** Whether the ship is too near a pole of the star for the field to point at it. */
export const isOffBelt = ({ tilt }: Readonly<Hold>): boolean =>
  Math.abs(tilt) > sin((TUNING.tilt * PI) / 180);

/** Lets go of the star, for whatever reason, and leaves the velocity as it is. */
export function letGo(
  s: Visitor,
  cause: Extract<ShipEvent, { type: 'slingEnd' }>['cause'],
  tell: Tell<ShipEvent>,
): void {
  if (!s.hold) return;
  s.hold = null;
  tell({ type: 'slingEnd', cause });
}

/** What the field does to the way in this step, last of all pushes. `stick` moves the circle: out above 0. */
export function roundStar(
  s: Visitor,
  { pitch, roll }: ShipInput,
  tell: Tell<ShipEvent>,
  dt: number,
): void {
  const { hold } = s;
  if (!hold) return;
  const now = seen(s, hold);
  const { r, far, speed, way, out, push, rises, needed, falls, square: tesla, tilt } = now;
  hold.tilt = tilt;
  if (isOffBelt(hold) || far - hold.radius > TUNING.reach) {
    letGo(s, 'parted', tell);
    return;
  }
  const { trim, keeps, climb } = TUNING;
  let asks = clamp(pitch, -1, 1) * climb;
  const { side } = hold;
  const lowest = lowestOf(s, now, hold);
  const canStay = s.tuning.starSlide && lowest !== null;
  hold.isSliding = !hold.isComing && lowest !== null && far < lowest - TUNING.low.step;
  // The circle of a ship that was bent off is where that ends.
  if (hold.isComing && side) hold.wide = far;
  else hold.wide += asks * dt;
  if ((far <= hold.wide && !side) || rises >= 0) hold.isComing = false;
  let wanted: number;
  // It rests there from then on, also when the gas has slowed the ship. Lower is the pilot's to ask for.
  if (canStay && !hold.isComing && hold.wide < lowest) {
    hold.wide = lowest;
    asks = Math.max(0, asks);
  }
  // Which way along `push` the star is to be, once the ship is at its side.
  if (hold.isComing && side && dot(push, side) < 0) for (let i = 0; i < 3; i++) push[i] = -push[i]!;
  const isDive = hold.isComing && side !== null;
  const mostIn = mostOf(s, tesla, bowOf(r, push, 1, hold.radius));
  const mostOut = () => mostOf(s, tesla, bowOf(r, push, -1, hold.radius));
  if (isDive) {
    // Off the face: all that there is for a ship aimed at the middle, and for others at least the bend whose circle just
    // clears it. The stick asks for more or less.
    const clears = bendClear(s, hold, far, speed, -far * dot(out, side));
    const able = mostOut();
    wanted = able > 0 ? -able * clamp(Math.max(hold.dive, clears / able) + pitch, 0, 1) : 0;
  } else if (hold.isComing) {
    // Straight along the line that touches the circle, which takes no push but the one against the star's pull.
    const aside = hold.wide / far;
    wanted = falls + trim * (rises + speed * Math.sqrt(1 - aside * aside));
  } else wanted = needed + trim * (rises - asks - clamp(keeps * (hold.wide - far), -climb, climb));
  // The share of the push that points at the star.
  const share = isDive ? 1 : Math.max(LEAST_SHARE, -dot(push, out));
  const most = wanted < 0 ? mostOut() : mostIn;
  const force = clamp(wanted / share, -most, most);
  // More than the line can give: it slides out, and stays where that ends.
  if (force === most && !hold.isComing && !canStay) hold.wide = Math.max(hold.wide, far);
  const bow = bowOf(r, push, force < 0 ? -1 : 1, hold.radius);
  hold.pull = force;
  hold.bow = bow;
  hold.toward = [...push];
  hold.most = most;
  // The heat of the current that this push takes: with less room to hang it takes more of it.
  const asked = (force * (TUNING.line / PI)) / (1000 * Math.max(bow, TUNING.shallow));
  const thick = Math.max(TUNING.thin, s.mist);
  hold.cost =
    tesla > 0 ? ((s.tuning.starPrice ?? 0) * asked * asked) / (tesla * Math.sqrt(thick)) : 0;
  hold.amps =
    tesla > 0 ? Math.abs(force) / (TUNING.perAmp * tesla * Math.max(bow, TUNING.shallow)) : 0;
  s.charge -= hold.cost * dt;
  if (s.charge < 0) {
    s.charge = 0;
    letGo(s, 'dry', tell);
    return;
  }
  s.slingSeconds += dt;
  pushShip(s, (v) => {
    for (let i = 0; i < 3; i++) v[i] = v[i]! + push[i]! * force * dt;
    // Square to the way it does no work, and a step is a straight piece of the circle.
    const after = Math.sqrt(dot(v, v));
    for (let i = 0; i < 3; i++) v[i] = (v[i]! * speed) / after;
  });
  // The nose leads as far as it would lag, so that the engine neither helps the line nor works against it. Whoever rolls
  // goes on rolling.
  const lead = force / speed / TUNING.turns;
  const nose: Dir = [way[0] + push[0] * lead, way[1] + push[1] * lead, way[2] + push[2] * lead];
  faceShip(s, nose, roll === 0 ? out : null, Math.min(1, TUNING.turns * dt));
}

const dot = (a: Readonly<Dir>, b: Readonly<Dir>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Readonly<Dir>, b: Readonly<Dir>): Dir => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The hold as the test page flies it. `starAmps` is the rating of the line, a property of the ship like its thrust. With this `starPrice` a hold at
 * the Lighthouse's far limit, 600 cu/s at 300 cu from its face, costs the 0.16 of a charge a second that its light gives there. */
export const STAR_HOLD: Readonly<
  Required<Pick<MapTuning, 'starField' | 'starPrice' | 'starAmps'>>
> = {
  starField: 10,
  starPrice: 0.18,
  starAmps: 3.8,
};
