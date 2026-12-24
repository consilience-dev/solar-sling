import {
  makeCorner,
  makeCourse,
  makeFirstMap,
  makeFlankMap,
  makeGlideMap,
  makeLadderMap,
  makeLighthouse,
  makeRingMap,
  makeRow,
} from '@/gen/momentum';
import { type ghosts, map, momentum } from '@/sim';
import type { Hands } from '../controls/input';
import type { Gauges } from './view';

/**
 * The one place where the page meets the shape of the model, so that a change to the model's types is a
 * change here and nowhere else in the page.
 */

export type Flight = momentum.Flight;

/** Hull pips of a fresh ship. */
export const HULL = 4;

/** The page's hands are the model's input as they are. */
export const toModel = (hands: Readonly<Hands>): momentum.FlightInput => hands;

export function gaugesOf(s: Readonly<Flight>, out: Gauges): Gauges {
  out.fuel = s.fuel / s.tuning.maxFuel;
  out.boosts = s.boostCharges;
  return out;
}

export const spentOf = (
  s: Readonly<Flight>,
): { fuelBurned: number; boostsUsed: number; emptySeconds: number } => ({
  fuelBurned: s.fuelBurned,
  boostsUsed: s.boosts,
  emptySeconds: s.emptySeconds,
});

/** The number of the open space without rings. */
export const FREE_FLIGHT = 0;
/** And of the row of pickups to be met from the side, which is a move to learn and no race either. */
export const ROW = -1;
/** The model wants somewhere to arrive. In free flight that is far beyond where anybody can fly, cu. */
const NOWHERE = 1e6;

/** No rings, so no clock and no race: open space, or the row. */
export const isFreeFlight = (leg: Readonly<momentum.FlightLeg>): boolean => leg.gates.length === 0;

function openSpace(density: number): momentum.FlightLeg {
  const map = makeRingMap(1, { density, isGentle: true });
  const destination = { ...map.destination, x: 0, y: 0, z: NOWHERE };
  return { ...map, gates: [], wisps: [], orbs: [], destination };
}

/** What the line of a sling that is thrown now would do: hold, pay out and take speed, or null for no use at all. */
export type SlingOffer = 'holds' | 'pays' | null;

export function slingOffer(s: Readonly<Flight>): SlingOffer {
  const { tuning, sling, slingWait, gas, fuel } = s;
  if (sling || slingWait > 0) return null;
  const speed = Math.hypot(s.vx - gas[0], s.vy - gas[1], s.vz - gas[2]);
  const slingPull = fuel > 0 ? tuning.slingPull : Math.min(tuning.slingPull, tuning.slingDry);
  const line = momentum.slingAt(speed, { ...tuning, slingPull });
  return line === 'holds' || line === 'pays' ? line : null;
}

/** In free flight nothing runs out, so that a pilot can try things for as long as they like. */
export function keepFresh(s: Flight): void {
  s.fuel = s.tuning.maxFuel;
  s.boostCharges = Math.max(s.boostCharges, 1);
  s.hull = HULL;
  s.w = s.entryW;
}

/** The belt course that came first stands here among the ring maps, to compare. */
const BELTS_AT = 4;
/** A corner round a star, hulls to glide on, and the side of a giant planet. The next ones after them are ring maps. */
export const CORNER_AT = 7;
export const GLIDE_AT = 8;
export const FLANK_AT = 9;
/** The turn of 143 degrees that course 3 had at first. */
export const HAIRPIN_AT = 10;

/** By kind. Raise one when what it builds changes, so that a run flown before is known to be older. */
const VERSIONS: Readonly<Record<string, number>> = {
  open: 1,
  row: 1,
  mist: 1,
  ladder: 2,
  corner: 2,
  glide: 1,
  flank: 1,
  belts: 1,
  rings: 1,
  lighthouse: makeLighthouse().version,
};

/** The open system round a white dwarf. It is one fixed place, so it has no seed and no slider changes it. */
export const LIGHTHOUSE: ghosts.CourseChoice = {
  kind: 'lighthouse',
  id: '1',
  version: VERSIONS.lighthouse!,
  options: {},
};
/** As far as the page's slider goes. A pasted run asking for more rocks could keep the page busy for minutes. */
const DENSITY = { min: 0.5, max: 2 };

/**
 * Which course has a number, from 1: a gentle ring map filled with mist, the same with thinner mist or none, one with a climb, the
 * three rings between belts, two new ring maps with a hairpin, a corner round a star, hulls to glide on, the side of
 * a giant planet, the ring map that course 3 had with its hairpin, and then new ring maps without end. For a ship with
 * a keel the gas is thinner on some and the par is that of a pilot who uses the engine. `density` scales the rocks and leaves rings, wisps and orbs alone. A recorded run keeps
 * this choice.
 */
export function chooseCourse(
  number: number,
  density: number,
  hasKeel = false,
): ghosts.CourseChoice {
  const choice = (kind: string, seed: number, more = {}): ghosts.CourseChoice => ({
    kind,
    id: String(seed),
    version: VERSIONS[kind]!,
    options: { density, ...more, ...(hasKeel ? { hasKeel } : {}) },
  });
  if (number === FREE_FLIGHT) return choice('open', 1);
  if (number === ROW) return choice('row', 1);
  if (number === 1) return choice('mist', 1);
  if (number === BELTS_AT) return choice('belts', 1);
  if (number === CORNER_AT) return choice('corner', 1);
  if (number === GLIDE_AT) return choice('glide', 1);
  if (number === FLANK_AT) return choice('flank', 1);
  if (number === HAIRPIN_AT) return choice('rings', 2, { isGentle: false });
  if (number === 2 || number === 3) return choice('ladder', number);
  return choice('rings', number - 1, { isGentle: false });
}

/** The same choice always builds the same course. */
export function buildCourse({ kind, id, options }: ghosts.CourseChoice): momentum.FlightLeg {
  const seed = Number(id);
  const density = Number(options.density);
  const hasKeel = options.hasKeel === true;
  if (kind === 'open') return openSpace(density);
  if (kind === 'row') return makeRow();
  if (kind === 'mist') return makeFirstMap(seed, density, { hasKeel });
  if (kind === 'ladder') return makeLadderMap(seed === 2 ? 2 : 3, { density, hasKeel });
  if (kind === 'corner') return makeCorner({ hasKeel });
  if (kind === 'glide') return makeGlideMap({ hasKeel });
  if (kind === 'flank') return makeFlankMap({ hasKeel });
  if (kind === 'belts') return makeCourse(seed, density);
  if (kind === LIGHTHOUSE.kind) return makeLighthouse();
  if (kind === 'rings') {
    return makeRingMap(seed, { density, isGentle: false, hasKeel, hasHairpin: true });
  }
  throw new Error(`No such course: ${kind}`);
}

/** The course of a run that may come from anybody, or null if this page has no such course. */
export function courseOf({ course }: Readonly<ghosts.GhostRun>): momentum.FlightLeg | null {
  const { kind, id, version } = course;
  const options = Object.fromEntries(course.options) as ghosts.CourseChoice['options'];
  const { density } = options;
  if (!Object.hasOwn(VERSIONS, kind) || VERSIONS[kind] !== version) return null;
  if (!/^[1-9]\d{0,8}$/.test(id)) return null;
  if (kind === LIGHTHOUSE.kind) return id === LIGHTHOUSE.id ? makeLighthouse() : null;
  if (kind === 'ladder' && id !== '2' && id !== '3') return null;
  // Courses 2 and 3 as they were before they had mist.
  if (kind === 'rings' && (options.isGentle !== false || options.hasHairpin === false)) return null;
  if (typeof density !== 'number' || !(density >= DENSITY.min && density <= DENSITY.max))
    return null;
  return buildCourse({ kind, id, version, options });
}

export const courseFor = (number: number, density: number, hasKeel = false): momentum.FlightLeg =>
  buildCourse(chooseCourse(number, density, hasKeel));

/** Rapidity for a ring when rings do not chain: a flight's rings together are worth about as much as a system. */
export const ringWorth = (leg: Readonly<momentum.FlightLeg>): number =>
  leg.gates.length > 3 ? RING_W.many : RING_W.few;
const RING_W = { few: 0.15, many: 0.08 };

/** Rings taken: those that the course asks for, how many it asks for, and those that are extra. */
export function ringsOf({ leg, gateTaken }: Readonly<Flight>): {
  gates: number;
  gatesOf: number;
  bonus: number;
} {
  const out = { gates: 0, gatesOf: 0, bonus: 0 };
  leg.gates.forEach(({ isBonus }, i) => {
    if (!isBonus) out.gatesOf += 1;
    if (gateTaken[i]) out[isBonus ? 'bonus' : 'gates'] += 1;
  });
  return out;
}

/** What the gas round the ship is: a stream that carries it, the dust of a planet's ring, or mist at rest. */
export function gasRound(s: Readonly<Flight>): 'stream' | 'dust' | 'mist' {
  const all = s.leg.mist ?? [];
  const gas = map.gasAt(all, s);
  if (gas && Math.hypot(...gas.flow) > STREAM) return 'stream';
  const dust = all.filter(({ look }) => look === 'dust');
  return map.gasAt(dust, s) ? 'dust' : 'mist';
}
/** Slower gas than this is mist, cu/s. */
const STREAM = 10;

/** The ship is where a current carries it back in. */
export function isPastEdge({ x, y, z, leg, tuning }: Readonly<Flight>): boolean {
  const { bounds } = leg;
  const isOut = (at: number, [from, to]: readonly [number, number]): boolean =>
    at < from || at > to;
  if (bounds) return isOut(x, bounds.x) || isOut(y, bounds.y) || isOut(z, bounds.z);
  const { softWall, endWall } = tuning;
  return Math.hypot(x, y) > softWall || isOut(z, [-endWall, leg.length + endWall]);
}
