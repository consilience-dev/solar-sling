import {
  addCharges,
  type Dir,
  giveDodge,
  type Point,
  SHIP_TUNING,
  type ShipEvent,
  type ShipInput,
  STEP_SECONDS,
  setGoal,
} from '../../flight/index';
import {
  createVisitor,
  crossTargets,
  flyMap,
  isThrough,
  MAP_TUNING,
  type MapEvent,
} from '../../map/index';
import type { Race, RaceCourse, RaceEvent, RaceOutcome, RaceTuning, Ring } from './types';

/**
 * Raise it with every change to how a flight goes, or to the starting values, since runs recorded before then no
 * longer fly the same. The test of the stored run fails when it has to be raised.
 */
export const RULES_VERSION = 14;

export const RACE_TUNING: Readonly<RaceTuning> = {
  ...SHIP_TUNING,
  ...MAP_TUNING,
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
    leg,
    tuning,
    events: [],
    w: entryW,
    entryW,
    topW: entryW,
    hull: TUNING.hull,
    hits: 0,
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

/** Arrived unhurt, through every ring, and inside par. */
export function raceStars(s: Race): [unhurt: boolean, gates: boolean, inPar: boolean] {
  if (s.outcome !== 'arrived') return [false, false, false];
  return [
    s.hits === 0,
    s.leg.gates.every((g, i) => g.isBonus || s.gateTaken[i] === 1),
    s.seconds <= parOf(s),
  ];
}

/**
 * Nothing but the gate or a wreck ends a race. A pilot who is lost or slow has all the time there is.
 *
 * Advances the race by `dt` real seconds. Call it with a fixed, small step, such as 1/120.
 */
export function stepRace(s: Race, input: ShipInput, dt = STEP_SECONDS): void {
  s.events.length = 0;
  if (s.outcome !== null) return;
  const tell = (event: ShipEvent | MapEvent) => judge(s, event);
  setGoal(s, nextRing(s));
  const from: Dir = flyMap(s, input, tell, dt);
  drainChain(s, dt);
  crossTargets(s, from, tell);
  if (s.hull <= 0) finish(s, 'wrecked', 'wreck');
  else if (isOpen(s) && isThrough(s, from, s.leg.destination)) finish(s, 'arrived', 'arrive');
}

/** A gate that is shut opens once everything that the course asks for is taken. */
export function isOpen({ leg, gateTaken }: Race): boolean {
  return !leg.destination.isShut || leg.gates.every((g, i) => g.isBonus || gateTaken[i] === 1);
}

/** The first ring of the course that is not taken yet, bonus rings aside, or the destination. */
export function nextRing(s: Race): Ring {
  return s.leg.gates.find((g, i) => !g.isBonus && s.gateTaken[i] === 0) ?? s.leg.destination;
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
}
