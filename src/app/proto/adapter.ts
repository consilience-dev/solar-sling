import { mapOf } from '@/pieces';
import { bodies, ghosts, map, momentum } from '@/sim';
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

/** No rings, so no clock and no race: open space, or the row. A lesson may have nothing but its last gate. */
export const isFreeFlight = (leg: Readonly<momentum.FlightLeg>): boolean =>
  leg.gates.length === 0 && !leg.isSafe;

/** What the line of a sling that is thrown now would do: hold, pay out and take speed, or null for no use at all. */
export type SlingOffer = 'holds' | 'pays' | null;

export function slingOffer(s: Readonly<Flight>): SlingOffer {
  const { tuning, sling, slingWait, gas, fuel } = s;
  if (sling || slingWait > 0) return null;
  const speed = Math.hypot(s.vx - gas[0], s.vy - gas[1], s.vz - gas[2]);
  const long = momentum.throwLength(speed, tuning);
  const slingPull = fuel > 0 ? tuning.slingPull : Math.min(tuning.slingPull, tuning.slingDry);
  const line = momentum.slingAt(speed, { ...tuning, slingPull }, long);
  return line === 'holds' || line === 'pays' ? line : null;
}

/** Whether the line of a sling thrown now would bring the ship round toward a place, and not away from it. */
export function swingsToward(
  s: Readonly<Flight>,
  hands: Readonly<Hands>,
  to: Readonly<{ x: number; y: number; z: number }>,
): boolean {
  const side = momentum.slingSide(s, toModel(hands));
  return side[0] * (to.x - s.x) + side[1] * (to.y - s.y) + side[2] * (to.z - s.z) > 0;
}

/** cu from the middle of the ship to the nearest skin of anything solid, as far as it is hit: below 0 it is inside. */
export const roomOf = (s: Parameters<typeof nearestTo>[0]): number => nearestTo(s).room;

/** The nearest solid body, by its index, how far its skin is, cu, and the place on the skin that is nearest. */
export function nearestTo({
  x,
  y,
  z,
  t,
  leg,
}: Readonly<Pick<Flight, 'x' | 'y' | 'z' | 't' | 'leg'>>): {
  index: number;
  room: number;
  skin: momentum.Dir;
} {
  const at: momentum.Dir = [0, 0, 0];
  const near = { index: -1, room: Number.POSITIVE_INFINITY, skin: [x, y, z] as momentum.Dir };
  leg.rocks.forEach((rock, index) => {
    momentum.rockAt(rock, t, at);
    const out = [x - at[0], y - at[1], z - at[2]] as const;
    const far = Math.hypot(...out);
    if (far - rock.radius >= near.room) return;
    const share = rock.radius / Math.max(far, 1e-9);
    near.index = index;
    near.room = far - rock.radius;
    near.skin = [at[0] + out[0] * share, at[1] + out[1] * share, at[2] + out[2] * share];
  });
  return near;
}

/** Whether a body of the course is a star: one that gives light. */
export function isStar(
  { gates, lamps, rocks }: Readonly<momentum.FlightLeg>,
  index: number,
): boolean {
  if (lamps?.some(({ rock }) => rock === index)) return true;
  const body = rocks[index];
  return gates.some((g) => g.light && g.x === body?.x && g.y === body.y && g.z === body.z);
}

export type Side = 'left' | 'right';

/** Where the last gate is for a pilot who begins: every flight begins with its nose along z and x to its right. */
export const sideOfGate = ({ destination }: Pick<momentum.FlightLeg, 'destination'>): Side =>
  destination.x < 0 ? 'left' : 'right';

/** In free flight nothing runs out, so that a pilot can try things for as long as they like. */
export function keepFresh(s: Flight): void {
  s.fuel = s.tuning.maxFuel;
  s.boostCharges = Math.max(s.boostCharges, 1);
  s.hull = HULL;
  s.w = s.entryW;
}

/** Rapidity for a ring when rings do not chain: a flight's rings together are worth about as much as a system. */
export const ringWorth = ({ gates }: Readonly<momentum.FlightLeg>): number =>
  gates.length > 3 ? RING_W.many : RING_W.few;
const RING_W = { few: 0.15, many: 0.08 };

/** A ship arrives in a system without boosts: what it leaves with is what it made of the star. */
export const hasBoosts = (leg: Readonly<momentum.FlightLeg>): boolean => !ghosts.isSystem(leg);

/**
 * How near to light speed the ship flies. In a system that is its own speed on a map to scale, which is little: the
 * crossing is where it comes near. On a course of rings it is what the rings have won.
 */
export function lightShareOf(s: Readonly<Flight>): number {
  if (!ghosts.isSystem(s.leg)) return Math.tanh(s.w);
  return (Math.hypot(s.vx, s.vy, s.vz) * KM_PER_CU) / bodies.LIGHT;
}
const KM_PER_CU = mapOf('lighthouse')!.kmPerCu;

/** Puts the rules that hang on the course into the tuning, for the player and for every ghost alike. */
export function fitTuning(tuning: momentum.FlightTuning, leg: Readonly<momentum.FlightLeg>): void {
  tuning.gateW = ringWorth(leg);
  tuning.startCharges = hasBoosts(leg) ? momentum.FLIGHT_TUNING.startCharges : 0;
}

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

/** What the gas round the ship is: a stream that carries it, the dust of a planet's ring, the thin top of a
 * whirlpool, or mist at rest. */
export function gasRound(s: Readonly<Flight>): 'stream' | 'dust' | 'mist' | 'top' {
  if (s.leg.whirlpool) return 'top';
  const all = s.leg.mist ?? [];
  const gas = map.gasAt(all, s);
  if (gas && Math.hypot(...gas.flow) > STREAM) return 'stream';
  const dust = all.filter(({ look }) => look === 'dust');
  return map.gasAt(dust, s) ? 'dust' : 'mist';
}
/**
 * A ship that can no longer be steered through what is ahead is told that it is too fast. At the gate of a system a
 * slow one only points the wrong way, so it is told nothing.
 */
export function isTooFast(s: Readonly<Flight>, approach: string | null, isGate: boolean): boolean {
  return approach === 'fast' && (!isGate || Math.hypot(s.vx, s.vy, s.vz) > FAST_AT_GATE);
}
/** cu/s. */
const FAST_AT_GATE = 300;

/** Slower gas than this is mist, cu/s. */
const STREAM = 10;

/**
 * A stream takes back what the engine gives: the nose is off its flow, and not far enough to get out soon. A nose
 * along the flow is there on purpose.
 */
export function isHeldByGas(s: Readonly<Flight>): boolean {
  // Once the gate is open the gas is the way home.
  if (map.isGateOpen(s)) return false;
  // On a line it is the line that holds it.
  if (s.sling || s.hold) return false;
  const flow = map.gasAt(s.leg.mist ?? [], s)?.flow;
  const speed = flow ? Math.hypot(...flow) : 0;
  if (!flow || speed <= STREAM) return false;
  const along = Math.abs(flow[0] * s.nose[0] + flow[1] * s.nose[1] + flow[2] * s.nose[2]) / speed;
  return along < NOSE.along && along > NOSE.across;
}
/** The nose is along a flow within 10 degrees of it, and across it from 60 degrees on, as cosines. */
const NOSE = { along: 0.985, across: 0.5 };

/** The ship is where a current carries it back in. */
export function isPastEdge({ x, y, z, leg, tuning }: Readonly<Flight>): boolean {
  const { bounds } = leg;
  const isOut = (at: number, [from, to]: readonly [number, number]): boolean =>
    at < from || at > to;
  if (bounds) return isOut(x, bounds.x) || isOut(y, bounds.y) || isOut(z, bounds.z);
  const { softWall, endWall } = tuning;
  return Math.hypot(x, y) > softWall || isOut(z, [-endWall, leg.length + endWall]);
}
