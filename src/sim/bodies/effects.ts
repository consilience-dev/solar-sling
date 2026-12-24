import type { Dir, Point } from '../flight/index';
import {
  addPull,
  type Lamp,
  type Moves,
  type Orbit,
  type Pull,
  placeAt,
  type Rock,
  type Track,
} from '../map/index';
import { horizonOf, LIGHT, lightOf, SUN_GM } from './laws';
import { ballsIn, tideOf } from './shape';
import { type Layout, layOut, type Placed } from './systems';
import type { Body, BodySystem, Falling, Scale } from './types';

/** What the bodies of a system do to a ship, in the words that a map already has: rocks, pulls and lamps. */

const TUNING = {
  /** From here out a pull fades, cu/s², and it is gone at so many times that distance. Nobody would feel it. */
  faintest: 5.9,
  gone: 1.67,
  /** A ship that touches a body is thrown clear at this share of the speed it takes to get away, and at least so fast. */
  shove: 0.65,
  leastShove: 60,
  mostShove: 400,
  /** The pull of a hole grows without end toward its horizon. It counts from here in, in horizons. */
  holeSkin: 1.3,
  /** Light is measured this far off, cu. */
  lampAt: 1000,
  /** A falling thing is worked out in steps so long, s, and one place is kept every so many. */
  step: 1 / 240,
  keep: 24,
};

/** What a map needs to know of a system. */
export interface Effects {
  /**
   * One for each body, in their order. After them come the other balls of stars that are drawn out, whose `of` says which
   * body they are part of.
   */
  rocks: Rock[];
  pulls: Pull[];
  lamps: Lamp[];
}

export interface EffectOptions {
  /** Where the middle of the system lies on the map. The origin if not given. */
  at?: Point;
  /** How many rocks the map has before these, so that each star knows which rock it is. */
  firstRock?: number;
  /** A pull weaker than this is left out, cu/s². */
  faintest?: number;
  /** False: a drawn-out star is hit as one ball of its size, not as the drop it is. */
  hasDrops?: boolean;
}

/** Speed of light at a scale, cu/s. */
export const lightSpeed = ({ km, pace }: Scale): number => (LIGHT * pace) / km;

/** G times a mass at a scale, cu³/s². */
export const pullOf = (mass: number, { km, pace }: Scale): number =>
  (SUN_GM * mass * pace * pace) / (km * km * km);

function heavy({ body, radius, orbits }: Placed, at: Point, scale: Scale, faintest: number): Pull {
  const isHole = body.kind === 'blackHole';
  const gm = pullOf(body.mass, scale);
  // Paczynski and Wiita: with GM / (r - horizon)² a hole without spin has its closest orbit where it truly is.
  // Spin draws the horizon in but pulls no less, and the difference between the two ways round it is the whirl's.
  const horizon = isHole ? horizonOf(body.mass) / scale.km : 0;
  const near = isHole ? horizon * TUNING.holeSkin : radius;
  const pull = gm / ((near - horizon) * (near - horizon));
  const fade = Math.max(near * 1.01, horizon + Math.sqrt(gm / faintest));
  const { axis, share } = body.spin ?? {};
  const whirl = isHole && axis && share ? wind(axis, body, scale) : undefined;
  return {
    ...{ x: at.x, y: at.y, z: at.z, pull, near, fade, reach: fade * TUNING.gone },
    ...moves(orbits),
    ...(isHole && { horizon }),
    ...(whirl && { whirl }),
  };
}

/** 2 G J / c² of a hole, where J is its spin share times G M² / c. */
function wind(axis: Dir, body: Body, scale: Scale): Dir {
  const gm = pullOf(body.mass, scale);
  const c = lightSpeed(scale);
  const by = (2 * (body.spin?.share ?? 0) * gm * gm) / (c * c * c);
  return [axis[0] * by, axis[1] * by, axis[2] * by];
}

const moves = (orbits: Orbit[]): Moves => (orbits.length > 0 ? { orbits } : {});

/** The way of a place on the line from one of a couple to the other. They share all orbits but the last. */
function between(own: Placed, other: Placed, share: number): Orbit[] {
  const [a, b] = [own.orbits.at(-1)!, other.orbits.at(-1)!];
  const mix = (p: Readonly<Dir>, q: Readonly<Dir>): Dir => [
    p[0] + (q[0] - p[0]) * share,
    p[1] + (q[1] - p[1]) * share,
    p[2] + (q[2] - p[2]) * share,
  ];
  return [
    ...own.orbits.slice(0, -1),
    { ...a, long: mix(a.long, b.long), wide: mix(a.wide, b.wide) },
  ];
}

/** The rocks, pulls and lamps of a system. Spread them into a map, and it does to every ship what the bodies would. */
export function effectsOf(
  system: BodySystem,
  {
    at = { x: 0, y: 0, z: 0 },
    firstRock = 0,
    faintest = TUNING.faintest,
    hasDrops = true,
  }: EffectOptions = {},
  { bodies, couples }: Layout = layOut(system),
): Effects {
  const { scale, charge } = system;
  const { x, y, z } = at;
  const rocks = bodies.map(({ body, radius, orbits }): Rock => {
    const away = Math.sqrt((2 * pullOf(body.mass, scale)) / radius);
    const shove = Math.min(TUNING.mostShove, Math.max(TUNING.leastShove, TUNING.shove * away));
    return { ...{ x, y, z, radius, vx: 0, vy: 0, vz: 0, shove }, ...moves(orbits) };
  });
  for (const { first, second, apart } of hasDrops ? couples : []) {
    for (const [i, k] of [
      [first, second],
      [second, first],
    ] as const) {
      const [own, other] = [bodies[i]!, bodies[k]!];
      const shape = tideOf(own, other, apart);
      const [main, ...more] = shape ? ballsIn(shape) : [];
      if (!main || more.length === 0) continue;
      const rock = rocks[i]!;
      rock.radius = own.radius * main.radius;
      for (const { at: along, radius } of more) {
        const orbits = between(own, other, (along * own.radius) / apart);
        rocks.push({ ...rock, radius: own.radius * radius, orbits, of: firstRock + i });
      }
    }
  }
  const lamps = bodies.flatMap(({ body, orbits }, i): Lamp[] => {
    const light = lightOf(body);
    if (!charge || light === 0) return [];
    const rate = charge * light;
    return [{ x, y, z, ...moves(orbits), light: { at: TUNING.lampAt, rate }, rock: firstRock + i }];
  });
  const pulls = bodies
    .map((b) => heavy(b, at, scale, faintest))
    .filter(({ pull }) => pull > faintest);
  return { rocks, pulls, lamps };
}

/**
 * The way of a thing that falls among the bodies, worked out before the flight. As a rock with this `track` it goes there
 * in every flight alike. It ends where it touches a body, or after `seconds`.
 */
export function fallPath(thing: Falling, { pulls, rocks }: Effects, seconds: number): Track {
  const { step, keep } = TUNING;
  const at: Dir = [thing.x, thing.y, thing.z];
  const v: Dir = [...thing.velocity];
  const places = [0, 0, 0];
  const force = (t: number): Dir => {
    const a: Dir = [0, 0, 0];
    const here = { x: at[0], y: at[1], z: at[2] };
    for (const p of pulls) addPull(p, here, a, t, v);
    return a;
  };
  const middle: Dir = [0, 0, 0];
  const hits = (t: number) =>
    rocks.some((rock) => {
      placeAt(rock, t, middle);
      const [x, y, z] = [at[0] - middle[0], at[1] - middle[1], at[2] - middle[2]];
      return x * x + y * y + z * z < rock.radius * rock.radius;
    });
  const steps = Math.round(seconds / step);
  // Leapfrog: it keeps the energy of an orbit over any number of rounds.
  let a = force(0);
  for (let i = 1; i <= steps; i++) {
    for (let k = 0; k < 3; k++) v[k] = v[k]! + (a[k]! * step) / 2;
    for (let k = 0; k < 3; k++) at[k] = at[k]! + v[k]! * step;
    a = force(i * step);
    for (let k = 0; k < 3; k++) v[k] = v[k]! + (a[k]! * step) / 2;
    if (i % keep !== 0) continue;
    places.push(at[0] - thing.x, at[1] - thing.y, at[2] - thing.z);
    if (hits(i * step)) break;
  }
  return { every: step * keep, places };
}
