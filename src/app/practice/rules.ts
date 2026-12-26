/** What this page asks of the model: where each place to practise is, and how nothing ever runs out. No DOM. */

import { makePractice } from '@/gen/momentum';
import { nearHull } from '@/render/momentum/flat-floor';
import { momentum } from '@/sim';
import { faceShip, placeShip } from '@/sim/flight';
import { addPull, holdable, STAR_HOLD } from '@/sim/map';
import { type Flight, HULL, nearestTo } from '../proto/adapter';
import { loopOf } from '../proto/loop';
import { applySettings, DEFAULTS } from '../proto/tune';

const TUNING = {
  /** Rapidity of the picture's light, which nothing on this page changes. */
  entryW: 0.8,
  /** What is broken, passed or landed on counts anew once the ship is so far from it, cu. */
  anew: { broken: 700, passed: 160 },
  /** Of the light that the star would ask for, so that there is always enough to hold it and never a goal reached. */
  charge: 0.5,
  /**
   * The star heats a ship nearer to its face than `from`, cu, and one that stays within `burns` burns up. It takes on
   * the heat of its place at this pace, 1/s, and gives it off again more slowly.
   */
  heat: { from: 1200, burns: 100, takes: 1.3, cools: 0.6 },
  /** The camera can take hold of what is so near to the middle of the picture, rad. */
  pick: 0.12,
  /**
   * The drive for far places: this fast at the face of the star, cu/s, and faster by this share of the way there each
   * second, up to `most`. It gets to its speed in about `builds` seconds, and comes down to a lower one this fast, 1/s.
   * Where it does not slow down by itself it flies at `even`.
   */
  drive: { near: 600, share: 0.2, most: 30_000, builds: 1.5, eases: 5, even: 6000 },
  /** On the sling the nose comes round to the way this fast, 1/s. */
  follows: 7,
  /** The whole stick turns the way round the line of the sling this fast, rad/s. */
  bends: 2.4,
  /** It does so in full unless it points nearly along the line: from an angle whose sine is one over this. */
  firm: 2,
  /** Near a hull the ship rolls its belly toward it by this share of what is left, 1/s, and no faster than this, rad/s. */
  levels: { share: 2.5, most: 1.6 },
  /** The words of the heat come from here on. */
  hot: 0.35,
};

export const { flown: MAP, seen: SEEN_MAP } = makePractice();
export const STAR = MAP.landmark;
const HULL_PLATE = MAP.surfaces[0]!;

type Dir = [number, number, number];
type Axis = 'x' | 'y' | 'z';

/** Unit vector along `v`. */
function unit(v: Readonly<Dir>): Dir {
  const long = Math.hypot(...v);
  return [v[0] / long, v[1] / long, v[2] / long];
}

export interface Spot {
  name: string;
  /** What to try there. {names} of buttons are filled in for the controller. */
  tell: string;
  at: Dir;
  way: Dir;
  speed: number;
  /** The drive for far places is on: its speed goes with the distance to the star. */
  isFar?: boolean;
  /** Where the roof points at first. Without it, up as the map has it. */
  up?: Dir;
}

/** From the star's middle toward the place where the ship starts, and square to that. */
const FROM_STAR = unit([-STAR.x, -STAR.y, -STAR.z]);
const ROUND_STAR = unit([-FROM_STAR[2], 0, FROM_STAR[0]]);
const overStar = (high: number): Dir => [
  STAR.x + FROM_STAR[0] * (STAR.radius + high),
  STAR.y + FROM_STAR[1] * (STAR.radius + high),
  STAR.z + FROM_STAR[2] * (STAR.radius + high),
];

export const SPOTS: readonly Spot[] = [
  {
    name: 'Space station',
    tell: 'The round thing ahead is the station. Fly a circle round it: press {watch} while it has an outline, then push toward it.',
    ...{ at: [0, 0, 0], way: [0, 0, 1], speed: 100 },
  },
  {
    name: 'Fly up to the hull',
    tell: 'Fly to the long hull. Near it, it becomes down: your ship and the view level out over it.',
    ...{ at: [-300, 260, 100], way: [-0.7, -0.24, 0.67], speed: 60 },
  },
  {
    name: 'Glide on the hull',
    tell: 'Do nothing and you will touch down and glide. Then lift off and try it yourself: belly down, sinking gently.',
    ...{ at: [HULL_PLATE.x, HULL_PLATE.y + 60, 150], way: [0, -0.09, 1], speed: 180 },
  },
  {
    name: 'Asteroids',
    tell: 'Weave between them. Pass one close with your belly toward it and the dodge comes back. You cannot glide on them yet.',
    ...{ at: [1100, 20, -250], way: [0.06, 0, 1], speed: 120 },
  },
  {
    name: 'Fly to the star',
    tell: 'The bright disc ahead is the star. Hold {thrust}. You go very fast out here and slow down by yourself as you get near.',
    ...{ at: [0, 500, 1500], way: [STAR.x, STAR.y - 500, STAR.z - 1500], speed: 200, isFar: true },
  },
  {
    name: 'Low over the star',
    tell: 'You are right over the star. Hold {sling} to grab it and fly round it. Lower down you burn up.',
    ...{ at: overStar(420), way: ROUND_STAR, speed: 640, isFar: true, up: FROM_STAR },
  },
];

export interface Choices {
  topSpeed: number;
  /** The push of the engine, cu/s². */
  engine: number;
  isLong: boolean;
}

/** `usual` for flying close to things. The race of today has 600, with an engine of 120. */
export const TOP_SPEED = {
  usual: 200,
  race: momentum.FLIGHT_TUNING.topSpeed,
  min: 100,
  max: 900,
  step: 50,
};

export const ENGINE = {
  usual: 300,
  race: momentum.FLIGHT_TUNING.thrust,
  min: 60,
  max: 600,
  step: 20,
};

/** Across the tightest circle that an engine can hold at a speed, cu. */
export const tightest = (speed: number, engine: number): number => (2 * speed * speed) / engine;

/** The race's own ship with the sling of the test pages, which can take hold of a star too. */
export function tuningFor({ topSpeed, engine, isLong }: Choices): momentum.FlightTuning {
  const tuning = { ...momentum.FLIGHT_TUNING };
  applySettings({ ...DEFAULTS, topSpeed }, tuning, 'pad');
  return Object.assign(tuning, loopOf([isLong ? 'long' : 'loop']), STAR_HOLD, {
    starSlide: true,
    slingRoof: true,
    thrust: engine,
  });
}

/** Changes the rules in the middle of a flight. A ship that is over a new top speed comes down to it. */
export function retune(s: Flight, choices: Choices, isFar = false): void {
  const before = s.tuning.topSpeed;
  delete s.tuning.slingLong;
  Object.assign(s.tuning, tuningFor(choices));
  if (isFar) return;
  const speed = speedOf(s);
  if (choices.topSpeed >= before || speed <= choices.topSpeed) return;
  const k = choices.topSpeed / speed;
  s.vx *= k;
  s.vy *= k;
  s.vz *= k;
}

export function flightAt(spot: Spot, choices: Choices): Flight {
  const s = momentum.createFlight(MAP, TUNING.entryW, tuningFor(choices));
  const [x, y, z] = spot.at;
  const long = Math.hypot(...spot.way);
  const way = spot.way.map((v) => v / long) as Dir;
  placeShip(
    s,
    { x, y, z },
    way,
    spot.isFar ? spot.speed : Math.min(spot.speed, choices.topSpeed),
    () => {},
  );
  // Low over the star its face is under the ship from the start.
  if (spot.up) s.up.splice(0, 3, ...spot.up);
  faceShip(s, s.nose, null, 0);
  keepUp(s);
  return s;
}

const gapTo = (s: Readonly<Flight>): number =>
  Math.hypot(s.x - STAR.x, s.y - STAR.y, s.z - STAR.z) - STAR.radius;

/** The drive for far places: how fast it goes, and how hard it pushes, by how far the star is. Call it before a step. */
export function driveFar(s: Flight, slowsDown: boolean, dt: number): void {
  const { near, share, most, builds, eases, even } = TUNING.drive;
  const top = slowsDown ? Math.min(most, near + share * Math.max(0, gapTo(s))) : even;
  Object.assign(s.tuning, { topSpeed: top, ceiling: 1.25 * most, thrust: top / builds });
  const speed = speedOf(s);
  if (speed <= top) return;
  const k = 1 + (top / speed - 1) * (1 - Math.exp(-eases * dt));
  s.vx *= k;
  s.vy *= k;
  s.vz *= k;
}

/**
 * On the sling the stick bends the way, as it is seen from the ship however that is rolled. The line keeps the ship on a
 * ball round the hook, and on that ball it can so go in any direction. The speed stays the same. Along the line itself
 * the stick does nothing: the ship turns that way already.
 */
export function bendSwing(
  s: Flight,
  { pitch, yaw }: Pick<momentum.FlightInput, 'pitch' | 'yaw'>,
  dt: number,
): void {
  if (!s.sling) return;
  const out = unit([s.x - s.sling.x, s.y - s.sling.y, s.z - s.sling.z]);
  const v: Dir = [s.vx, s.vy, s.vz];
  const outward = v[0] * out[0] + v[1] * out[1] + v[2] * out[2];
  const round = v.map((x, i) => x - outward * out[i]!) as Dir;
  const speed = Math.hypot(...round);
  if (speed < 1) return;
  // Square to the line and to the way, and as fast.
  const side: Dir = [
    out[1] * round[2] - out[2] * round[1],
    out[2] * round[0] - out[0] * round[2],
    out[0] * round[1] - out[1] * round[0],
  ];
  const asks = side.reduce((sum, x, i) => sum + x * (pitch * s.up[i]! + yaw * s.right[i]!), 0);
  const held = Math.min(1, Math.hypot(pitch, yaw));
  const angle = Math.min(held, Math.max(-held, (TUNING.firm * asks) / speed)) * TUNING.bends * dt;
  const [c, n] = [Math.cos(angle), Math.sin(angle)];
  [s.vx, s.vy, s.vz] = round.map((x, i) => x * c + side[i]! * n + outward * out[i]!) as Dir;
}

/** On the sling the nose follows the way, so that a ship that lets go can push straight on. */
export function followWay(s: Flight, dt: number): void {
  const speed = speedOf(s);
  if (speed < 1) return;
  const way: Dir = [s.vx / speed, s.vy / speed, s.vz / speed];
  faceShip(s, way, null, 1 - Math.exp(-TUNING.follows * dt));
}

/** Near a hull the ship rolls its belly toward it. The nose stays where it points. */
export function levelOut(s: Flight, dt: number): void {
  const near = nearHull(s.leg.surfaces, s);
  if (!near) return;
  const { up, right } = s;
  const dot = (v: Readonly<Dir>) => near.out.reduce((sum, x, i) => sum + x * v[i]!, 0);
  // Straight at the hull no roll brings the belly nearer.
  const [high, beside] = [dot(up), dot(right)];
  const lies = Math.hypot(high, beside);
  const { share, most } = TUNING.levels;
  const wants = Math.atan2(beside, high) * share * lies * near.share;
  const angle = Math.min(most, Math.max(-most, wants)) * dt;
  const [c, n] = [Math.cos(angle), Math.sin(angle)];
  for (let i = 0; i < 3; i++) {
    const [u, r] = [up[i]!, right[i]!];
    up[i] = u * c + r * n;
    right[i] = r * c - u * n;
  }
}

/** Nothing runs out and nothing stays broken. Call it after every step. */
export function keepUp(s: Flight): void {
  s.fuel = s.tuning.maxFuel;
  s.boostCharges = s.tuning.maxCharges;
  s.hull = HULL;
  s.w = s.entryW;
  s.charge = TUNING.charge;
  if (s.gliding < 0) s.glided.fill(0);
  const { broken, passed } = TUNING.anew;
  s.leg.rocks.forEach((rock, i) => {
    if (!s.rockHit[i] && !s.skimmed[i]) return;
    const away = Math.hypot(rock.x - s.x, rock.y - s.y, rock.z - s.z) - rock.radius;
    if (away > broken) s.rockHit[i] = 0;
    if (away > passed) s.skimmed[i] = 0;
  });
}

export const speedOf = (s: Readonly<Flight>): number => Math.hypot(s.vx, s.vy, s.vz);

/** How hard the star pulls here, as a share of what the engine can push. */
export function pullShare(s: Readonly<Flight>): number {
  const force: Dir = [0, 0, 0];
  for (const pull of s.leg.pulls ?? []) addPull(pull, s, force, s.t);
  return Math.hypot(...force) / s.tuning.thrust;
}

/** A press of the sling now takes hold of the star, and does not throw the hook. */
export const isStarInReach = (s: Flight): boolean => !s.hold && !s.sling && holdable(s);

/** Something the camera can stay on. */
export interface Body {
  name: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

/** Everything that stands there, each lump of balls as the one asteroid that it is. */
export const BODIES: readonly Body[] = (() => {
  const { x, y, z, radius } = MAP.station;
  const parts = new Set(MAP.giants.flatMap((giant) => giant.rocks));
  const lumps = MAP.giants.map((giant): Body => {
    const balls = giant.rocks.map((i) => MAP.rocks[i]!);
    const middle = (axis: Axis) => balls.reduce((sum, b) => sum + b[axis], 0) / balls.length;
    const at = { x: middle('x'), y: middle('y'), z: middle('z') };
    const far = balls.map((b) => Math.hypot(b.x - at.x, b.y - at.y, b.z - at.z) + b.radius);
    return { name: 'the asteroid', ...at, radius: Math.max(...far) };
  });
  const single = MAP.rocks.flatMap((rock, i): Body[] =>
    i === STAR.rock || i === MAP.station.rock || parts.has(i)
      ? []
      : [{ name: 'the asteroid', x: rock.x, y: rock.y, z: rock.z, radius: rock.radius }],
  );
  return [
    { name: 'the star', x: STAR.x, y: STAR.y, z: STAR.z, radius: STAR.radius },
    { name: 'the station', x, y, z, radius },
    ...lumps,
    ...single,
  ];
})();

/** What stands in the middle of the picture, or nearest to it, seen from the ship along the unit vector `way`. */
export function bodyIn(s: Readonly<Flight>, way: readonly [number, number, number]): Body | null {
  let best: Body | null = null;
  let least = TUNING.pick;
  let near = Number.POSITIVE_INFINITY;
  for (const body of BODIES) {
    const to = [body.x - s.x, body.y - s.y, body.z - s.z] as const;
    const far = Math.hypot(...to);
    const cos = (to[0] * way[0] + to[1] * way[1] + to[2] * way[2]) / far;
    const half = Math.asin(Math.min(1, body.radius / far));
    const off = Math.max(0, Math.acos(Math.min(1, Math.max(-1, cos))) - half);
    // Of two that both cover the middle, the nearer one is in front.
    if (off > least || (off === least && far >= near)) continue;
    [best, least, near] = [body, off, far];
  }
  return best;
}

/** How hot the ship is after so long at its place, 0 to 1. At 1 it burns up. */
export function heatAfter(heat: number, s: Readonly<Flight>, dt: number): number {
  const { from, burns, takes, cools } = TUNING.heat;
  const gap = gapTo(s);
  if (s.events.some((e) => e.type === 'hit' && e.index === STAR.rock)) return 1;
  const there = Math.max(0, (from - gap) / (from - burns));
  const pace = there > heat ? takes : cools;
  return Math.min(1, heat + (there - heat) * (1 - Math.exp(-pace * dt)));
}

export const isHot = (heat: number): boolean => heat >= TUNING.hot;

type Event = Readonly<momentum.FlightEvent>;

/** What has just happened, in words that say why. Null for what needs none. */
export function wordsFor(event: Event): string | null {
  const { type, cause } = event;
  if (type === 'hit') {
    // The star has burnt it up, which has words of its own.
    if (event.index === STAR.rock) return null;
    if (event.index === MAP.station.rock) return 'You hit the station. It pushes you off';
    if (event.index === undefined) return 'You hit the hull too hard to glide';
    return 'You hit an asteroid. It pushes you off';
  }
  if (type === 'slingNo') {
    if (event.why === 'slow')
      return 'Too slow for the hook. It turns your speed, and you have almost none';
    if (event.why === 'star') return 'The hook has something solid in its way on that side';
    return null;
  }
  if (type === 'slingEnd' && cause === 'parted')
    return 'The line snapped or slipped off: you were too fast, too far out, or over the top of the star';
  if (type === 'glide') return 'Gliding. Keep your belly toward the hull. The dodge is back';
  if (type === 'bounce') return 'Bounced. You came down a bit too fast. Sink more gently to glide';
  if (type === 'break') return 'Smashed it. A dodge breaks small asteroids';
  if (type === 'flipReset' && cause === 'skim') return 'Close pass, belly first. The dodge is back';
  if (type === 'nearMiss')
    return 'Close! With your belly toward the asteroid it gives the dodge back';
  if (type === 'dodgeEmpty') return 'The dodge is not back yet';
  return null;
}

/** What will happen on the hull, and what to do about it. */
export function landingWords({ kind, closing }: Readonly<momentum.Landing>): string {
  const sinks = `Sinking at ${Math.round(closing)}`;
  if (kind === 'glide') return `${sinks}: gentle enough to glide`;
  if (kind === 'bounce') return `${sinks}: a bit fast, you will bounce`;
  if (kind === 'hit') return `${sinks}: too fast, you will hit`;
  return 'Turn your belly to the hull to glide on it';
}

export const isOut = (s: Readonly<Flight>): boolean => {
  const { x, y, z } = MAP.bounds;
  return s.x < x[0] || s.x > x[1] || s.y < y[0] || s.y > y[1] || s.z < z[0] || s.z > z[1];
};

/** cu to the nearest solid thing. */
export const roomOf = (s: Readonly<Flight>): number => nearestTo(s).room;
