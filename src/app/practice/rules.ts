/** What this page asks of the model: where each place to practise is, and how nothing ever runs out. No DOM. */

import { makePractice } from '@/gen/momentum';
import { momentum } from '@/sim';
import { placeShip } from '@/sim/flight';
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
  heat: { from: 360, burns: 90, takes: 1.3, cools: 0.6 },
  /** The camera can take hold of what is so near to the middle of the picture, rad. */
  pick: 0.12,
  /** The words of the heat come from here on. */
  hot: 0.35,
};

export const { flown: MAP, seen: SEEN_MAP } = makePractice();
export const STAR = MAP.landmark;
const HULL_PLATE = MAP.surfaces[0]!;

type Dir = [number, number, number];
type Axis = 'x' | 'y' | 'z';

export interface Spot {
  name: string;
  /** What to try there. {names} of buttons are filled in for the controller. */
  tell: string;
  at: Dir;
  way: Dir;
  speed: number;
}

export const SPOTS: readonly Spot[] = [
  {
    name: 'Open space',
    tell: 'Fly anywhere. {thrust} pushes where the nose points. Then turn, press {sling} and hold it to swing on the hook.',
    ...{ at: [0, 0, 0], way: [-0.45, 0.1, 0.89], speed: 160 },
  },
  {
    name: 'Beside the star',
    tell: 'You are flying past the star. Hold {sling} to grab it and circle it. Too close and you burn up.',
    ...{ at: [-480, 0, 700], way: [0, 0, 1], speed: 260 },
  },
  {
    name: 'Space station',
    tell: 'Fly a circle round it. Start with top speed 200 and engine 300 ({panel}). Look at it, press {watch} to keep it in view, then push toward it.',
    ...{ at: [-230, -60, -2050], way: [0, 0, 1], speed: 120 },
  },
  {
    name: 'Asteroids',
    tell: 'Weave between them. Pass one close with your belly toward it and the dodge comes back. You cannot glide on them yet.',
    ...{ at: [1500, 20, -250], way: [0.06, 0, 1], speed: 160 },
  },
  {
    name: 'Hull to glide on',
    tell: 'Do nothing and you will touch down and glide. Then lift off and try it yourself: belly down, sinking gently.',
    ...{ at: [HULL_PLATE.x, HULL_PLATE.y + 80, 100], way: [0, -0.09, 1], speed: 200 },
  },
];

export interface Choices {
  topSpeed: number;
  /** The push of the engine, cu/s². */
  engine: number;
  isLong: boolean;
}

export const TOP_SPEED = { usual: momentum.FLIGHT_TUNING.topSpeed, min: 100, max: 900, step: 50 };

export const ENGINE = { usual: momentum.FLIGHT_TUNING.thrust, min: 60, max: 600, step: 20 };

/** Across the tightest circle that an engine can hold at a speed, cu. */
export const tightest = (speed: number, engine: number): number => (2 * speed * speed) / engine;

/** The race's own ship with the sling of the test pages, which can take hold of a star too. */
export function tuningFor({ topSpeed, engine, isLong }: Choices): momentum.FlightTuning {
  const tuning = { ...momentum.FLIGHT_TUNING };
  applySettings({ ...DEFAULTS, topSpeed }, tuning, 'pad');
  return Object.assign(tuning, loopOf([isLong ? 'long' : 'loop']), STAR_HOLD, {
    starSlide: true,
    thrust: engine,
  });
}

/** Changes the rules in the middle of a flight. A ship that is over a new top speed comes down to it. */
export function retune(s: Flight, choices: Choices): void {
  const before = s.tuning.topSpeed;
  delete s.tuning.slingLong;
  Object.assign(s.tuning, tuningFor(choices));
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
  placeShip(s, { x, y, z }, way, Math.min(spot.speed, choices.topSpeed), () => {});
  keepUp(s);
  return s;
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
  const gap = Math.hypot(s.x - STAR.x, s.y - STAR.y, s.z - STAR.z) - STAR.radius;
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
