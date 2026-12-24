import {
  addCharges,
  type Dir,
  giveDodge,
  type Point,
  placeShip,
  SHIP_TUNING,
  type ShipEvent,
  STEP_SECONDS,
  setGoal,
  speedOf,
  stockShip,
} from '../../flight/index';
import {
  createVisitor,
  crossTargets,
  flyMap,
  isThrough,
  MAP_TUNING,
  type MapEvent,
} from '../../map/index';
import { offerBack, takeOffer } from './back';
import { nextRing } from './course';
import type {
  Mark,
  Race,
  RaceCourse,
  RaceEvent,
  RaceInput,
  RaceOutcome,
  RaceTuning,
} from './types';

/**
 * Raise it with every change to how a flight goes, or to the starting values, since runs recorded before then no
 * longer fly the same. The test of the stored run fails when it has to be raised.
 */
export const RULES_VERSION = 16;

export const RACE_TUNING: Readonly<RaceTuning> = {
  ...SHIP_TUNING,
  ...MAP_TUNING,
  backHold: 0.4,
  backCost: 3,
  backNear: 600,
  backAway: 2,
  backFar: 600,
  backSlow: 60,
  gateReset: false,
  skimW: 0,
  skimBoosts: 0,
  hitW: 0.1,
  gateW: 0.15,
  ringChain: true,
  chainW: 0.06,
  chainStep: 0.01,
  chainShare: 0.7,
};

/** The button to go back has done its work, and has to be let go. */
const SPENT = -1;

const TUNING = {
  hull: 4,
  maxW: 5,
  /** Par of a course that names none, against crossing it straight at the speed that ships enter with. */
  parShare: 1.25,
  /** The ship never falls below this share of its entry rapidity. */
  floorShare: 0.5,
};

/** `tuning` is kept, not copied, so whoever owns it can change it while the ship flies. */
export function createRace(
  leg: RaceCourse,
  entryW: number,
  tuning: RaceTuning = { ...RACE_TUNING },
): Race {
  return {
    ...createVisitor(leg, tuning),
    vz: leg.entrySpeed ?? tuning.entrySpeed,
    leg,
    tuning,
    events: [],
    w: entryW,
    entryW,
    topW: entryW,
    hull: TUNING.hull,
    hits: 0,
    returns: 0,
    penalty: 0,
    mark: null,
    backHeld: 0,
    offer: null,
    hasPassed: false,
    awayFor: 0,
    rocksBroken: 0,
    flipResets: 0,
    gateResets: 0,
    skims: 0,
    nearMisses: 0,
    gates: 0,
    chain: 0,
    chainLeft: 0,
    longestChain: 0,
    outcome: null,
  };
}

/** Seconds to beat for a star. */
export function parOf({ leg, tuning }: Race): number {
  return leg.par ?? (TUNING.parShare * leg.length) / tuning.entrySpeed;
}

/** What the clock shows: the seconds flown, and those that going back has cost. The rocks move by the first alone. */
export const clockOf = ({ seconds, penalty }: Pick<Race, 'seconds' | 'penalty'>): number =>
  seconds + penalty;

/** Arrived unhurt, through every ring, and inside par. */
export function raceStars(s: Race): [unhurt: boolean, gates: boolean, inPar: boolean] {
  if (s.outcome !== 'arrived') return [false, false, false];
  return [
    s.hits === 0,
    s.leg.gates.every((g, i) => g.isBonus || s.gateTaken[i] === 1),
    clockOf(s) <= parOf(s),
  ];
}

/**
 * Nothing but the gate or a wreck ends a race. A pilot who is lost or slow has all the time there is.
 *
 * Advances the race by `dt` real seconds. Call it with a fixed, small step, such as 1/120.
 */
export function stepRace(s: Race, input: RaceInput, dt = STEP_SECONDS): void {
  s.events.length = 0;
  if (s.outcome !== null) return;
  const tell = (event: ShipEvent | MapEvent) => judge(s, event);
  s.mark ??= markAt(s, -1, s);
  if (isBackHeld(s, input, dt)) goBack(s, tell);
  const ring = nextRing(s);
  setGoal(s, ring);
  const from: Dir = flyMap(s, input, tell, dt);
  drainChain(s, dt);
  crossTargets(s, from, tell);
  if (s.hull <= 0) finish(s, 'wrecked', 'wreck');
  else if (isOpen(s) && isAtEnd(s, from)) finish(s, 'arrived', 'arrive');
  if (s.outcome === null) offerBack(s, from, ring, dt);
  else takeOffer(s);
}

/** Through the gate at the end, or at rest beside a buoy. */
function isAtEnd(s: Race, from: Readonly<Dir>): boolean {
  const { destination: end } = s.leg;
  if (end.rest === undefined) return isThrough(s, from, end);
  const [x, y, z] = [s.x - end.x, s.y - end.y, s.z - end.z];
  const isNear = x * x + y * y + z * z <= end.radius * end.radius;
  return isNear && speedOf(s) < end.rest;
}

/** A gate that is shut opens once everything that the course asks for is taken. */
export function isOpen({ leg, gateTaken }: Race): boolean {
  return !leg.destination.isShut || leg.gates.every((g, i) => g.isBonus || gateTaken[i] === 1);
}

/** What a skim was of, and where the ship was. */
type Skimmed = Point & { index: number };

type Of<Type> = Extract<MapEvent, { type: Type }>;

/** What an event of the ship or the map means in a race. */
function judge(s: Race, event: ShipEvent | MapEvent): void {
  if (event.type === 'crash') hit(s, event);
  else if (event.type === 'break') breakRock(s, event);
  else if (event.type === 'pass') pass(s, event);
  else if (event.type === 'target') takeRing(s, event.index);
  else s.events.push(event);
  if (event.type === 'glide') land(s, event.surface);
}

/** It counts for as long as the way back is offered, and once until it is let go. */
function isBackHeld(s: Race, { back = false }: RaceInput, dt: number): boolean {
  if (!back) s.backHeld = 0;
  else if (s.backHeld !== SPENT) s.backHeld = s.offer ? s.backHeld + dt : 0;
  // A step may end a hair short of it.
  if (s.backHeld === SPENT || s.backHeld < s.tuning.backHold - dt / 2) return false;
  s.backHeld = SPENT;
  return true;
}

const markAt = ({ fuel, boostCharges, dodgeReady }: Race, ring: number, p: Point): Mark => {
  return { ring, x: p.x, y: p.y, z: p.z, fuel, boostCharges, dodgeReady };
};

/** To the middle of the last ring, at the speed that ships enter with, straight at the next one. */
function goBack(s: Race, tell: (event: ShipEvent) => void): void {
  const { mark } = s;
  if (!mark) return;
  const next = nextRing(s);
  const way: Dir = [next.x - mark.x, next.y - mark.y, next.z - mark.z];
  const far = Math.sqrt(way[0] * way[0] + way[1] * way[1] + way[2] * way[2]) || 1;
  const { entrySpeed = s.tuning.entrySpeed } = s.leg;
  placeShip(s, mark, [way[0] / far, way[1] / far, way[2] / far], entrySpeed, tell);
  stockShip(s, mark);
  // A rock that swings through the ring just then does no harm.
  s.invuln = Math.max(s.invuln, s.tuning.invulnSeconds);
  takeOffer(s);
  s.returns += 1;
  s.penalty += s.tuning.backCost;
  drainChain(s, s.tuning.backCost);
  const { x, y, z } = mark;
  s.events.push({ type: 'back', ...(mark.ring >= 0 && { index: mark.ring }), x, y, z });
}

function finish(s: Race, outcome: RaceOutcome, type: RaceEvent['type']): void {
  s.outcome = outcome;
  s.events.push({ type, x: s.x, y: s.y, z: s.z });
}

function addRapidity(s: Race, dw: number): void {
  s.w = Math.min(TUNING.maxW, Math.max(s.entryW * TUNING.floorShare, s.w + dw));
  s.topW = Math.max(s.topW, s.w);
}

/** Running into something costs hull and cruise speed. */
function hit(s: Race, event: Of<'crash'>): void {
  if (!s.leg.isSafe) s.hull -= 1;
  s.hits += 1;
  addRapidity(s, -s.tuning.hitW);
  s.events.push({ ...event, type: 'hit' });
}

/** A rock that burst gives the dodge back that it burst on. */
function breakRock(s: Race, event: Of<'break'>): void {
  s.rocksBroken += 1;
  s.events.push(event);
  if (recharge(s, 'break', { index: event.index })) s.flipResets += 1;
}

/** A close pass pays, but only with the underside to the rock. */
function pass(s: Race, { index, isBelly, x, y, z }: Of<'pass'>): void {
  if (isBelly) {
    paySkim(s, { index, x, y, z });
    return;
  }
  s.nearMisses += 1;
  s.events.push({ type: 'nearMiss', index, x, y, z });
}

/** A glide gives the dodge back, once a surface. */
function land(s: Race, surface: number): void {
  if (s.glided[surface] === 1) return;
  s.glided[surface] = 1;
  if (recharge(s, 'glide', { surface })) s.flipResets += 1;
}

function paySkim(s: Race, what: Skimmed): void {
  const { skimW, skimBoosts, maxCharges } = s.tuning;
  s.skims += 1;
  addRapidity(s, skimW);
  s.events.push({ type: 'skim', gain: skimW, ...what });
  if (recharge(s, 'skim', what)) s.flipResets += 1;
  else if (skimBoosts > 0 && s.boostCharges < maxCharges) {
    addCharges(s, skimBoosts);
    s.events.push({ type: 'skimBoost', ...what });
  }
}

/** Gives the charge of the dodge back, and says whether it was missing. */
function recharge(
  s: Race,
  cause: 'gate' | 'skim' | 'glide' | 'break',
  what: { index: number } | { surface: number },
): boolean {
  if (!giveDodge(s)) return false;
  s.events.push({ type: 'flipReset', cause, ...what, x: s.x, y: s.y, z: s.z });
  return true;
}

function drainChain(s: Race, dt: number): void {
  if (s.chain === 0) return;
  s.chainLeft = Math.max(0, s.chainLeft - dt);
  if (s.chainLeft > 0) return;
  if (s.chain > 1) s.events.push({ type: 'chainBreak', chain: s.chain });
  s.chain = 0;
}

/** Counts a ring into the chain, and returns the rapidity it is worth. */
function growChain(s: Race): number {
  const { ringChain, chainW, chainStep, chainShare, gateW } = s.tuning;
  const { par, gates } = s.leg;
  if (!ringChain || par === undefined) return gateW;
  s.chain += 1;
  s.chainLeft = (chainShare * par) / (gates.filter((g) => !g.isBonus).length + 1);
  s.longestChain = Math.max(s.longestChain, s.chain);
  return chainW + chainStep * (s.chain - 1);
}

function takeRing(s: Race, index: number): void {
  const { x, y, z, light } = s.leg.gates[index]!;
  s.gates += 1;
  // The light of a star is for the crossing. It makes no stream faster and is no ring of a chain.
  const gain = light ? 0 : growChain(s);
  addRapidity(s, gain);
  s.events.push({ type: 'gate', index, gain, x, y, z });
  if (gain > 0 && s.chain > 1) s.events.push({ type: 'chainGrow', chain: s.chain, x, y, z });
  if (s.tuning.gateReset && recharge(s, 'gate', { index })) s.gateResets += 1;
  // Nobody can be set down in the middle of a star.
  if (!light) s.mark = markAt(s, index, { x, y, z });
}
