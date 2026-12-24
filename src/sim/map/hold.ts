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
import type { MapTuning, Visitor, WorldMap } from './types';
import { addPull } from './world';

/**
 * The hold: beside a star with a magnetic field the line of the sling trails behind the ship and carries a current,
 * which returns through the gas. The field pushes sideways on it. That turns the way of the ship round the star and
 * never changes its speed. `MapTuning.starField` switches it on. In the race it is off.
 */
const TUNING = {
  /** What the largest current gives, cu/s² for each tesla that stands square to the line. */
  perTesla: 1450,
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
  /** A ship that would come nearer to the face than this, or meet it, is led round at this height, cu. */
  clear: 14,
  /** The gas is at least this thick for the price, although the map draws none so near the face. */
  thin: 0.3,
  /** How fast the ship comes round to its way with the star under it, 1/s. */
  turns: 12,
};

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
  /** The push now, cu/s²: toward the star above 0. And the most that field and line can give there. */
  pull: number;
  most: number;
  /** The charge that it takes now, 1/s. */
  cost: number;
  /** Magnetic latitude of the ship, as a sine. */
  tilt: number;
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
  return {
    ...{ far, out, way, speed, push, square, rises },
    /** Toward the star, cu/s²: what a circle takes here beyond the star's own pull, and that pull, below 0. */
    needed: (speed * speed - rises * rises) / far + dot(falls, out),
    falls: dot(falls, out),
    most: Math.min(s.tuning.slingPull, TUNING.perTesla * square),
    tilt: dot(star.axis, out),
  };
}

/** Whether a press now would take hold of the star, for a pilot of the computer's too. */
export function holdable(s: Visitor): boolean {
  if (!s.tuning.starField) return false;
  const star = starOf(s.leg);
  if (!star) return false;
  const { far, speed, needed, most, tilt } = seen(s, star);
  return (
    speed >= s.tuning.slingLeast &&
    far - star.radius <= TUNING.reach &&
    Math.abs(tilt) < sin((TUNING.tilt * PI) / 180) &&
    most >= TUNING.least * needed
  );
}

/** Whether the star is ahead and can be held, and the ship still has something to get there: when to tell a pilot. */
export function isStarAhead(s: Visitor): boolean {
  if (s.hold || s.sling || s.charge >= 1 || !holdable(s)) return false;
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
    s.holdSpent = false;
    return input;
  }
  if (isPressed && !s.sling && holdable(s)) {
    const star = starOf(s.leg)!;
    const { far, rises, speed } = seen(s, star);
    const isComing = rises < 0;
    const past = isComing ? Math.sqrt(Math.max(0, 1 - (rises / speed) * (rises / speed))) : 1;
    const wide = Math.max(far * past, star.radius + TUNING.clear);
    s.hold = {
      ...star,
      wide,
      isComing: isComing && far > wide,
      pull: 0,
      most: 0,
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
  const { far, speed, way, out, push, rises, needed, falls, most, tilt } = now;
  if (Math.abs(tilt) > sin((TUNING.tilt * PI) / 180) || far - hold.radius > TUNING.reach) {
    letGo(s, 'parted', tell);
    return;
  }
  const { trim, keeps, climb } = TUNING;
  const asks = clamp(pitch, -1, 1) * climb;
  hold.wide += asks * dt;
  if (far <= hold.wide || rises >= 0) hold.isComing = false;
  let wanted: number;
  if (hold.isComing) {
    // Straight along the line that touches the circle, which takes no push but the one against the star's pull.
    const aside = hold.wide / far;
    wanted = falls + trim * (rises + speed * Math.sqrt(1 - aside * aside));
  } else wanted = needed + trim * (rises - asks - clamp(keeps * (hold.wide - far), -climb, climb));
  // The share of the push that points at the star.
  const share = Math.max(cos((60 * PI) / 180), -dot(push, out));
  const force = clamp(wanted / share, -most, most);
  // More than the line can give: it slides out, and stays where that ends.
  if (force === most && !hold.isComing) hold.wide = Math.max(hold.wide, far);
  hold.pull = force;
  hold.most = most;
  hold.tilt = tilt;
  const tesla = now.square;
  const asked = force / 1000;
  const thick = Math.max(TUNING.thin, s.mist);
  hold.cost =
    tesla > 0 ? ((s.tuning.starPrice ?? 0) * asked * asked) / (tesla * Math.sqrt(thick)) : 0;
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

/** The hold as the test page flies it. With this `starPrice` a hold at
 * the Lighthouse's far limit, 600 cu/s at 300 cu from its face, costs the 0.16 of a charge a second that its light gives there. */
export const STAR_HOLD: Readonly<Required<Pick<MapTuning, 'starField' | 'starPrice'>>> = {
  starField: 10,
  starPrice: 0.18,
};
