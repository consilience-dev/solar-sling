import { atan2, lerp, PI } from '@/core/dmath';
import { type Dir, dodged, type ShipInput, STEP_SECONDS, slingAt } from '../../flight/index';
import { addPull, approachTo, rockAt } from '../../map/index';
import { LostWatch, pushWay } from './back';
import { nextRing } from './step';
import type { Race, RaceInput, Ring } from './types';

/** Test pilots. They measure whether a course is dangerous to a careless pilot and fair to a good one. */
export type Pilot = (s: Race) => RaceInput;

/** How to get to a new velocity: turn and push, or at once. */
type Means = 'thrust' | 'dodge' | 'boost';

/** What is held for a dodge, in either frame. */
type Stick = Pick<ShipInput, 'pitch' | 'yaw' | 'dirX' | 'dirY' | 'dirZ'>;

const TUNING = {
  /** The speed the pilots fly at, cu/s: the one they enter with. */
  cruise: 160,
  /** Stick per radian off the wanted direction, and per rad/s of turn. */
  aim: 5,
  damp: 0.9,
  /** The nose is close enough to push (cosine). */
  aligned: 0.9,
  /** Room a pilot leaves beside a rock, cu. */
  casualRoom: 8,
  aceRoom: 14,
  /** Less room than this counts as a hit when there is no time for more, cu. */
  aceClose: 6,
  /** Longest piece of a bend, and of the path of a swinging rock, that it takes as straight, s. */
  aceBend: 0.5,
  /** The casual pilot sees a rock this long before it would hit, s, and reacts this much later. */
  casualSight: 1.4,
  casualDelay: 0.4,
  /** Speed off the wanted velocity that is good enough, cu/s. */
  casualSlack: 12,
  aceSlack: 3,
  /** The careful pilot looks this far ahead, s, and plans this often, s. */
  aceSight: 6,
  acePlan: 0.1,
  /** The first-timer acts on what was there this long ago, s. */
  firstDelay: 0.5,
  /**
   * With a stall or a brake it uses it when it will pass the ring outside its disc within so many seconds, when
   * it flies away from the ring faster than `firstStray`, cu/s, or when a rock is so near.
   */
  firstSight: 1.5,
  firstStray: 60,
  /** Changes of velocity it weighs up, cu/s, each in this many directions round the way to the ring. */
  aceChanges: [8, 16, 28, 45, 70, 100, 140],
  aceDirections: 16,
  /** Speeds along the way to the ring that it weighs up, as shares of its cruise. */
  aceSpeeds: [0, 0.3, 0.6, 0.8],
  /** Seconds lost to starting and stopping a turn. */
  aceTurn: 0.3,
  /**
   * Under a pull it makes good a change of velocity in so many seconds, thrusts for more than this share of its
   * thrust, and stays out of where the pull is more than this many times its thrust.
   */
  aceSettle: 0.3,
  aceEffort: 0.5,
  aceWeight: 1,
  /** What it weighs: a hit against its nearness, the way to the ring, fuel spent, and wisps when it is low. */
  aceFear: 4000,
  aceHaste: 0.2,
  aceSoon: 0.3,
  aceGateSoon: 10,
  aceGateMost: 5,
  /** Being too slow or too fast costs this much per cu/s. More than the fuel, or it would never speed up again. */
  aceHurry: 1,
  aceThrift: 0.35,
  aceWorry: 1.5,
  aceLoyalty: 10,
  /**
   * Slower than `slowest` for so many seconds it is stuck behind a rock, as going round costs it more than waiting. Then
   * for so many seconds being off the way to the ring matters only this much.
   */
  acePatience: 2,
  aceDetour: 3,
  aceDetourGate: 0.3,
  aceWisp: 25,
  aceBoostPrice: 30,
  /** The one charge is worth keeping for when it matters. */
  aceDodgePrice: 20,
  /**
   * A ring seen more from its side than this (cosine) is flown to from in front: to a point as far out as this
   * share of the distance, and no faster than the distance in so many seconds.
   */
  sideOn: 0.6,
  /**
   * With a keel the nose goes a little past the way it wants, by this share of what is missing. A ship this many times
   * faster than it wants to be fires the jets at its nose, or turns round and pushes when its keel is in, and it thrusts when it is this much
   * too slow, cu/s. A bend takes so much of the keel's bite, for looking ahead.
   */
  keelLead: 0.4,
  keelTooFast: 1.35,
  keelSlack: 4,
  keelShare: 0.6,
  /** The engine pilot flies at this share of the speed that the keel can carry through the next corner, cu/s at least. */
  engineShare: 0.6,
  engineLeast: 160,
  /**
   * The slinger throws where the way to the next ring turns by more than this (cosine of 30 degrees), once the anchor
   * will lie to the side of the ring (cosine), and lets go when it will pass within this share of the ring's radius. It
   * flies at this speed, cu/s, which the line holds, and gives up after so many seconds or beside a rock.
   */
  slingTurn: 0.866,
  slingSide: 0.998,
  slingAim: 0.5,
  /** Or, as the circle may lie a little askew, at its nearest, within so many of its radii. */
  slingWide: 2,
  /** Nearer than so many lengths of the line no way off the circle may lead to the ring. */
  slingFar: 2.2,
  slingCruise: 260,
  slingLongest: 3,
  /** The racer comes to a sling this fast, though the line then pays out. Faster gains it nothing. */
  racerCruise: 450,
  slingRoom: 1.2,
  /** Whoever mends the line after a swing does so once it leads past more than this share of the ring's radius. */
  mendFrom: 0.5,
  /**
   * The one who listens: does what it is told so many seconds late. It is told to let go of the trigger after so many
   * seconds on end at more than this speed, cu/s, and takes it up again below the other.
   */
  listenLate: 0.5,
  /** Seconds between two looks at the way ahead, as on the page. */
  listenEvery: 0.15,
  listenHeld: 3,
  listenFast: 350,
  listenSlow: 250,
  /** Farther aside than this (cosine) a ring is not what the ship is on its way to, and nothing is said of it. */
  listenToward: 0.64,
  /** The cheat goes so fast, is sure of a ring within this share of its radius, and takes so long to be safe, s. */
  cheatCruise: 450,
  cheatAim: 0.8,
  cheatSpare: 0.02,
  inFront: 1,
  edge: 0.05,
  sideSeconds: 1.2,
  slowest: 40,
};

export const idle = (): ShipInput => ({
  engine: 'rocket',
  pitch: 0,
  yaw: 0,
  roll: 0,
  thrust: false,
  boost: false,
  dodge: false,
  dirX: 0,
  dirY: 0,
  dirZ: 0,
});

export const dot = (a: Readonly<Dir>, b: Readonly<Dir>): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: Readonly<Dir>): number => Math.sqrt(dot(a, a));
/** a + b * k */
export const plus = (a: Readonly<Dir>, b: Readonly<Dir>, k = 1): Dir => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
export const minus = (a: Readonly<Dir>, b: Readonly<Dir>): Dir => plus(a, b, -1);
export const times = (a: Readonly<Dir>, k: number): Dir => [a[0] * k, a[1] * k, a[2] * k];
export const unit = (a: Readonly<Dir>): Dir => times(a, 1 / (length(a) || 1));
const cross = (a: Readonly<Dir>, b: Readonly<Dir>): Dir => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const at = (p: { x: number; y: number; z: number }): Dir => [p.x, p.y, p.z];
export const velocity = (s: Race): Dir => [s.vx, s.vy, s.vz];

/** Never touches the controls: where the course itself takes a ship. */
export function handsOffPilot(): Pilot {
  return () => idle();
}

/** Holds thrust and never turns. */
export function straightPilot(): Pilot {
  return () => ({ ...idle(), thrust: true });
}

/**
 * Holds its entry speed, aims for the next ring and sees a rock only when it is close, and late. A person who
 * does not know the game yet, nor its dodge.
 */
export function casualPilot(): Pilot {
  const delay = Math.round(TUNING.casualDelay / STEP_SECONDS);
  const seen: number[] = [];
  let away: { rock: number; way: Dir } | null = null;
  return (s) => {
    const { casualSight, casualRoom, casualSlack, cruise } = TUNING;
    const v = velocity(s);
    const among = rocksNear(s, casualSight, casualRoom);
    const threat = nextHit({ p: at(s), v, from: 0, to: casualSight }, casualRoom, among);
    seen.push(threat.rock);
    const noticed = seen.length > delay ? seen.shift()! : -1;
    if (noticed < 0) away = null;
    else if (away?.rock !== noticed) away = { rock: noticed, way: awayFrom(s, noticed) };
    if (away) return push(s, away.way);
    const goal = times(unit(minus(at(nextRing(s)), at(s))), cruise);
    if (hasKeel(s)) return steer(s, goal);
    const want = minus(goal, v);
    return length(want) > casualSlack ? push(s, want) : idle();
  };
}

/** What a first-timer has learned beyond stick and thrust. */
export type FirstTool = 'none' | 'stall' | 'brake';

/**
 * Somebody who has never flown: points the nose at the next ring and pushes, half a second late, and never
 * thinks of the drift. With a tool it also slows down when it sees that it will overshoot or meet a rock.
 */
export function firstTimer(tool: FirstTool = 'none'): Pilot {
  const delay = Math.round(TUNING.firstDelay / STEP_SECONDS);
  const seen: { way: Dir; alarm: boolean }[] = [];
  return (s) => {
    const alarm = tool !== 'none' && isInTrouble(s);
    seen.push({ way: minus(at(nextRing(s)), at(s)), alarm });
    const { way, alarm: noticed } = seen.length > delay ? seen.shift()! : seen[0]!;
    const hands = push(s, way);
    if (!noticed) return hands;
    if (tool === 'brake') return { ...hands, thrust: false, brake: true };
    // The stick has to be let go for the press that stalls.
    if (s.dodgeReady === 1 && !s.dodgeWasDown) return { ...idle(), dodge: true };
    return s.stall > 0 ? { ...hands, thrust: false } : hands;
  };
}

/**
 * Somebody who has never flown either, as late, but points the nose where the push is missing and not at the ring, and
 * holds a speed. Everybody who points at the ring ends up circling it.
 */
export function pushingPilot(speed = TUNING.cruise): Pilot {
  const delay = Math.round(TUNING.firstDelay / STEP_SECONDS);
  const seen: Dir[] = [];
  return (s) => {
    seen.push(pushWay(s, speed));
    const want = seen.length > delay ? seen.shift()! : seen[0]!;
    return length(want) > TUNING.casualSlack ? push(s, want) : idle();
  };
}

/** Flies like `pilot`, and goes back to the last ring when `isWanted`. */
function goingBack(pilot: Pilot, isWanted: (s: Race) => boolean): Pilot {
  let returns = 0;
  let isHeld = false;
  return (s) => {
    const isBack = s.returns !== returns;
    returns = s.returns;
    isHeld = !isBack && (isHeld || isWanted(s));
    return { ...pilot(s), back: isHeld };
  };
}

/** The first-timer who takes the offer of the page to go back when lost, as late as everything else. */
export function returningFirstTimer(): Pilot {
  const watch = new LostWatch();
  const delay = Math.round(TUNING.firstDelay / STEP_SECONDS);
  let offered = 0;
  return goingBack(firstTimer(), (s) => {
    offered = watch.update(s, STEP_SECONDS) ? offered + 1 : 0;
    return offered > delay;
  });
}

/** The racer who goes back after a miss and does not come round. */
export function returningRacer(speed = TUNING.racerCruise): Pilot {
  let ring: Ring | null = null;
  let isBound = false;
  return goingBack(racerPilot(speed), (s) => {
    const next = nextRing(s);
    if (next !== ring) isBound = false;
    ring = next;
    const v = velocity(s);
    const way = minus(at(ring), at(s));
    if (s.sling) return false;
    if (dot(way, v) > TUNING.listenToward * length(way) * length(v)) isBound = true;
    // Nearer than its radius it may still go through a ring that it sees from the side.
    const isMissed = isBound && dot(way, v) < 0 && length(way) > ring.radius;
    if (isMissed) isBound = false;
    return isMissed;
  });
}

/**
 * The cheat: takes a ring at full speed, whichever way that leads, and is already holding the button to go back, so that
 * it starts out again at once and well aimed. It does so where the way turns by more than this (cosine). The price of
 * going back has to be so high that it loses.
 */
export function cheatingPilot(turn = 1, speed = TUNING.cheatCruise): Pilot {
  const races = racerPilot(speed);
  const flies: Pilot = (s) => {
    const way = minus(at(nextRing(s)), at(s));
    const v = velocity(s);
    if (s.sling || dot(way, v) <= 0 || missOf(way, v) > TUNING.cheatAim * nextRing(s).radius)
      return races(s);
    const among = rocksNear(s, TUNING.aceSight, TUNING.aceClose);
    const line = { p: at(s), v, from: 0, to: length(way) / length(v) };
    const { rock } = nextHit(line, TUNING.aceClose, among);
    // Well aimed it has nothing to do but push.
    return rock < 0 ? { ...push(s, way), thrust: true } : races(s);
  };
  return goingBack(flies, (s) => {
    const { gates, destination } = s.leg;
    const ring = nextRing(s);
    if (ring === destination || s.sling) return false;
    const next = gates.indexOf(ring);
    const after = gates.find((g, i) => i > next && !g.isBonus && s.gateTaken[i] === 0);
    const v = velocity(s);
    const way = minus(at(ring), at(s));
    // Where and when it crosses the plane of the ring. It has to be through before the button counts.
    const normal = ring.normal ?? [0, 0, 1];
    const soon = dot(way, normal) / dot(v, normal);
    if (!(soon > 0 && soon < s.tuning.backHold - TUNING.cheatSpare)) return false;
    if (length(plus(way, v, -soon)) > TUNING.cheatAim * ring.radius) return false;
    const on = unit(minus(at(after ?? destination), at(ring)));
    return dot(unit(v), on) < turn;
  });
}

/** The ship is about to miss the ring, is flying away from it, or is about to meet a rock. */
function isInTrouble(s: Race): boolean {
  const { firstSight, firstStray, casualRoom } = TUNING;
  const v = velocity(s);
  const speed = length(v);
  if (speed < firstStray) return false;
  const ring = nextRing(s);
  const way = minus(at(ring), at(s));
  const until = dot(way, v) / (speed * speed);
  if (until < 0) return true;
  if (until < firstSight && length(plus(way, v, -until)) > ring.radius) return true;
  const among = rocksNear(s, firstSight, casualRoom);
  return nextHit({ p: at(s), v, from: 0, to: firstSight }, casualRoom, among).rock >= 0;
}

/**
 * Sees everything, takes every ring in turn, spends fuel sparingly, refills it on the way and is never hit. A
 * course is fair if it gets through without the dodge. At a low `cruise` it is the timid pilot, who creeps
 * past every rock.
 */
export function carefulPilot({ dodges = true, cruise = TUNING.cruise } = {}): Pilot {
  return plannedPilot(dodges, () => cruise, true);
}

function plannedPilot(dodges: boolean, cruise: () => number, boosts: boolean): Pilot {
  let wait = 0;
  let goal: Dir | null = null;
  let waited = 0;
  let detour = 0;
  return (s) => {
    wait -= STEP_SECONDS;
    detour -= STEP_SECONDS;
    waited = length(velocity(s)) < TUNING.slowest ? waited + STEP_SECONDS : 0;
    if (waited > TUNING.acePatience) {
      waited = 0;
      detour = TUNING.aceDetour;
    }
    if (goal === null || wait <= 0) {
      wait = TUNING.acePlan;
      const next = plan(s, goal ?? velocity(s), dodges, cruise(), boosts, detour > 0);
      goal = next.goal;
      if (next.means === 'boost') return { ...idle(), boost: true };
      if (next.stick) return { ...idle(), dodge: true, ...next.stick };
    }
    if (hasKeel(s)) return steer(s, goal);
    const change = minus(goal, velocity(s));
    const pull = pullOn(s);
    if (length(pull) > 0) return holdAgainst(s, change, pull);
    return length(change) > TUNING.aceSlack ? push(s, change) : idle();
  };
}

/**
 * The same pilot, but it uses its engine: it flies as fast as the keel lets it take the next corner, with a margin. A
 * course where it does not beat the careful one punishes speed.
 */
export function enginePilot(share = TUNING.engineShare): Pilot {
  return keptBy((s) => Math.max(TUNING.engineLeast, share * cornerSpeed(s)), false);
}

/** Full thrust from start to end, and nothing else but steering. It shows how much a course punishes speed. */
export function neverLiftsPilot(): Pilot {
  const steerer = keptBy((s) => Math.max(TUNING.cruise, length(velocity(s))), false);
  return (s) => ({ ...steerer(s), thrust: true });
}

/**
 * Flies without a keel, faster than the thrust alone could take the corners, and turns at the rings with the sling: out to
 * the side of the next one, and off again once its way leads there.
 */
export function slingerPilot(speed = TUNING.slingCruise): Pilot {
  const between = keptBy(() => speed, false);
  let began = 0;
  let last = Number.POSITIVE_INFINITY;
  return (s) => {
    const v = velocity(s);
    const ring = nextRing(s);
    // A ring seen from its edge cannot be flown through, so the circle has to lead to a place in front of it.
    const { way } = wayTo(s, ring, speed);
    const ahead = unit(v);
    const along = dot(way, ahead);
    const miss = length(plus(way, ahead, -along));
    const isOnLine = along > 0 && miss < TUNING.slingAim * ring.radius;
    const hands = between(s);
    if (s.sling) {
      const isLost = s.slingSeconds - began > TUNING.slingLongest;
      const isNearest = along > 0 && miss > last && last < TUNING.slingWide * ring.radius;
      last = along > 0 ? miss : Number.POSITIVE_INFINITY;
      return { ...push(s, way), thrust: false, sling: !isOnLine && !isNearest && !isLost };
    }
    began = s.slingSeconds;
    last = Number.POSITIVE_INFINITY;
    const { slingReach, slingDry } = s.tuning;
    const isNear = length(way) < TUNING.slingFar * slingReach;
    const isDry = s.fuel <= 0 && dot(v, v) / slingReach > slingDry;
    const turns = !isNear && !isDry && dot(ahead, unit(way)) < TUNING.slingTurn;
    if (!turns || isOnLine || s.slingWait > 0 || !isClear(s, unit(plus(way, ahead, -along))))
      return hands;
    // The nose chooses the side.
    const lean = plus(s.nose, ahead, -dot(s.nose, ahead));
    // With a keel the stick does, and it is right over at once.
    const isReady =
      isSteadied(s) || dot(unit(lean), unit(plus(way, ahead, -along))) > TUNING.slingSide;
    return { ...push(s, way), sling: isReady && !s.slingWasDown };
  };
}

/** The slinger who uses the engine between the rings, and gives some of that speed away in every swing. */
export function racerPilot(speed = TUNING.racerCruise): Pilot {
  return slingerPilot(speed);
}

/** The racer who also mends its line: if a swing has left it a little off, it dodges once to where it wants to go. */
export function menderPilot(speed = TUNING.racerCruise): Pilot {
  const race = racerPilot(speed);
  let isOff = false;
  return (s) => {
    const hands = race(s);
    if (s.sling) isOff = true;
    if (!isOff || s.sling || hands.sling) return hands;
    const mend = s.dodgeReady === 1 && !s.dodgeWasDown ? mendingDodge(s, speed) : null;
    if (!mend) return hands;
    isOff = false;
    return { ...idle(), dodge: true, ...mend };
  };
}

/** The dodge after which the ship goes through the ring ahead, past no rock too near, when without it it would not. */
function mendingDodge(s: Race, speed: number): Stick | null {
  const ring = nextRing(s);
  const { way } = wayTo(s, ring, speed);
  const now = velocity(s);
  let least = TUNING.mendFrom * ring.radius;
  if (dot(way, now) <= 0 || missOf(way, now) < least) return null;
  let best: Stick | null = null;
  const among = rocksNear(s, TUNING.aceSight, TUNING.aceRoom);
  for (const [x, y] of ROUND) {
    const dir = plus(times(s.right, x), s.up, y);
    const after = plus(now, dodged(s, dir, s.tuning).change);
    const miss = missOf(way, after);
    if (dot(way, after) <= 0 || miss >= least) continue;
    if (straightHit(s, after, among) < length(way) / length(after)) continue;
    least = miss;
    best = { yaw: x, pitch: y, dirX: dir[0], dirY: dir[1], dirZ: dir[2] };
  }
  return best;
}

/** How far a ship at this velocity passes from where `way` leads. */
function missOf(way: Dir, v: Dir): number {
  const ahead = unit(v);
  return length(plus(way, ahead, -dot(way, ahead)));
}

/** What a page says to a pilot, as it is in one step. */
interface Said {
  /** What to do about a ring that they come to too fast. */
  move: 'sling' | 'stall' | null;
  /** The swing, by its number, that may be let go now, as the way then leads through the ring. */
  letGo: number;
  /** To let go of the trigger. */
  isTooFast: boolean;
}

/** How somebody listens, and what the page says. Seconds and cu/s. */
interface Listener {
  late?: number;
  /** For the end of a swing. */
  releaseLate?: number;
  /** Whether the page also speaks up when a fast ship is not on its way to the ring, as after a sharp corner. */
  isCalledBack?: boolean;
  /** Told to let go of the trigger after it was held so long at more than this speed, until below the other. */
  held?: number;
  tooFast?: number;
  slowAgain?: number;
}

/**
 * Somebody who has never flown and holds the trigger, but does what the page says, a little late: lets go of the
 * trigger when they are too fast, and swings or stalls when they come to a ring too fast. The end of a swing they see
 * coming, so there they may be quicker.
 */
export function listeningPilot({
  late = TUNING.listenLate,
  releaseLate = TUNING.listenLate,
  isCalledBack = false,
  tooFast = TUNING.listenFast,
  slowAgain = TUNING.listenSlow,
  held: longest = TUNING.listenHeld,
}: Listener = {}): Pilot {
  const flies = firstTimer();
  const said: Said[] = [];
  let held = 0;
  let isOff = false;
  let move: Said['move'] = null;
  let wait = 0;
  const heard = (delay: number) => said.at(-1 - Math.round(delay / STEP_SECONDS));
  return (s) => {
    const speed = length(minus(velocity(s), s.gas));
    held = s.thrusting ? held + STEP_SECONDS : 0;
    wait -= STEP_SECONDS;
    if (s.sling) move = null;
    else if (wait <= 0) {
      wait = TUNING.listenEvery;
      move = moveFor(s, speed, isCalledBack);
    }
    said.push({
      move,
      letGo: isLetGo(s) ? s.slings : 0,
      isTooFast: held > longest && speed > tooFast,
    });
    if (heard(late)?.isTooFast) isOff = true;
    if (speed < slowAgain) isOff = false;
    const flown = flies(s);
    const hands = { ...flown, thrust: flown.thrust && !isOff && s.stall <= 0 };
    if (s.sling) return { ...hands, sling: heard(releaseLate)?.letGo !== s.slings };
    const told = heard(late)?.move;
    if (told === 'sling') return { ...hands, sling: !s.slingWasDown };
    // The stick has to be let go for the press that stalls.
    if (told === 'stall' && s.dodgeReady === 1 && !s.dodgeWasDown)
      return { ...idle(), dodge: true };
    return hands;
  };
}

/** The swing may end, as the ship would go through the ring from here. */
function isLetGo(s: Race): boolean {
  const ring = nextRing(s);
  const way = minus(at(ring), at(s));
  const v = velocity(s);
  return s.sling !== null && dot(way, v) > 0 && missOf(way, v) < ring.radius;
}

function moveFor(s: Race, speed: number, isCalledBack: boolean): Said['move'] {
  const ring = nextRing(s);
  const way = minus(at(ring), at(s));
  const v = velocity(s);
  const isBound = dot(way, v) > TUNING.listenToward * length(way) * length(v);
  const isLost = isCalledBack && !isBound && speed > TUNING.cruise;
  if (!isLost && !(isBound && approachTo(s, ring) === 'fast')) return null;
  const line = s.slingWait > 0 ? 'none' : slingAt(speed, s.tuning);
  return line === 'holds' || line === 'pays' ? 'sling' : 'stall';
}

/** No rock lies on the first half of the circle that the sling would take. */
function isClear(s: Race, side: Dir): boolean {
  const { slingReach } = s.tuning;
  const v = velocity(s);
  const ahead = unit(v);
  const long = slingReach / length(v);
  for (const [x, y] of ROUND) {
    // From behind the anchor forward: x is how far round it has come, seen from the anchor.
    if (y < 0) continue;
    const p = plus(plus(at(s), side, slingReach * (1 - x)), ahead, slingReach * y);
    const after = s.t + long * atan2(y, x);
    for (let i = 0; i < s.leg.rocks.length; i++) {
      const rock = s.leg.rocks[i]!;
      const off = minus(rockAt(rock, after, [0, 0, 0]), p);
      const reach = rock.radius * TUNING.slingRoom + s.tuning.radius;
      if (s.rockHit[i] !== 1 && dot(off, off) < reach * reach) return false;
    }
  }
  return true;
}

/** A careful pilot whose cruise changes as it flies. */
function keptBy(cruise: (s: Race) => number, dodges: boolean): Pilot {
  let now = TUNING.cruise;
  const pilot = plannedPilot(dodges, () => now, false);
  return (s) => {
    now = cruise(s);
    return pilot(s);
  };
}

/** The speed at which the keel, or else the thrust, holds the arc from here through the next ring to the one after. */
function cornerSpeed(s: Race): number {
  const { gates, destination } = s.leg;
  const next = gates.findIndex((g, i) => !g.isBonus && s.gateTaken[i] === 0);
  if (next < 0) return s.tuning.topSpeed;
  const after = gates.find((g, i) => i > next && !g.isBonus && s.gateTaken[i] === 0) ?? destination;
  const [a, b, c] = [at(s), at(gates[next]!), at(after)];
  const [p, q, r] = [minus(b, a), minus(c, b), minus(c, a)];
  const twice = length(cross(p, q));
  const force = hasKeel(s) ? s.tuning.keelBite : s.tuning.thrust;
  if (twice === 0) return s.tuning.topSpeed;
  return Math.min(
    s.tuning.topSpeed,
    Math.sqrt((force * length(p) * length(q) * length(r)) / (2 * twice)),
  );
}

export const hasKeel = ({ tuning, drifting, engine }: Race): boolean =>
  tuning.keelBite > 0 && !drifting && engine === 'rocket';

/**
 * Flies with the keel: it points where it wants to go, a little past it while the way still bends, and thrusts when it
 * is too slow. What a pull or moving gas does to the ship it makes good with the nose.
 */
function steer(s: Race, goal: Dir): ShipInput {
  const { keelLead, keelTooFast, keelSlack } = TUNING;
  const v = velocity(s);
  const want = length(goal);
  const isFast = length(v) > Math.max(want, TUNING.slowest) * keelTooFast;
  if (isFast && !isSteadied(s)) return push(s, minus(goal, v));
  const through = plus(minus(goal, s.gas), pullOn(s), -1 / s.tuning.keelGrip);
  if (length(through) < TUNING.slowest) return push(s, minus(goal, v));
  const bend = minus(unit(goal), unit(v));
  const hands = push(s, plus(unit(through), bend, length(v) > TUNING.slowest ? keelLead : 0));
  const isSlow = dot(v, unit(goal)) < want - keelSlack;
  return { ...hands, thrust: hands.thrust && isSlow && !isFast, reverse: isFast };
}

function pullOn(s: Race): Dir {
  const pull: Dir = [0, 0, 0];
  for (const p of s.leg.pulls ?? []) addPull(p, s, pull);
  return pull;
}

/** Pushes for a change of velocity and against a pull at once: it thrusts for so much of the time as it takes. */
function holdAgainst(s: Race, change: Dir, pull: Dir): ShipInput {
  const need = minus(times(change, 1 / TUNING.aceSettle), pull);
  const hands = push(s, need);
  return length(need) > TUNING.aceEffort * s.tuning.thrust ? hands : { ...hands, thrust: false };
}

/** The way to a ring, and how fast: to its middle, or to a point in front of it when seen from the side. */
function wayTo(s: Race, ring: Ring, cruise: number): { way: Dir; speed: number } {
  const way = minus(at(ring), at(s));
  const far = length(way);
  const facing = dot(way, ring.normal ?? [0, 0, 1]);
  if (Math.abs(facing) >= TUNING.sideOn * far) return { way, speed: cruise };
  const side = facing < 0 ? -1 : 1;
  const speed = Math.min(cruise, Math.max(TUNING.slowest, far / TUNING.sideSeconds));
  return { way: plus(way, ring.normal ?? [0, 0, 1], -side * TUNING.inFront * far), speed };
}

/** The velocity that misses every rock ahead and leads to the next ring at the least cost. */
function plan(
  s: Race,
  goal: Dir,
  dodges: boolean,
  cruise: number,
  boosts: boolean,
  isStuck: boolean,
): { goal: Dir; means: Means; stick: Stick | null } {
  const now = velocity(s);
  const here = at(s);
  const { way, speed } = wayTo(s, nextRing(s), cruise);
  const far = length(way);
  const ahead = unit(way);
  const to = times(ahead, speed);
  const time = Math.max(TUNING.aceSoon, far / speed);
  const thirst = 1 - s.fuel / s.tuning.maxFuel;
  const thrift = TUNING.aceThrift * (1 + TUNING.aceWorry * thirst * thirst);
  // Being off the way to the ring matters more the nearer it is.
  const most = isStuck ? TUNING.aceDetourGate : TUNING.aceGateMost;
  const weight = Math.min(most, TUNING.aceGateSoon / time);
  let best = goal;
  let means: Means = 'thrust';
  let stick: Stick | null = null;
  let least = Number.POSITIVE_INFINITY;
  const keeled = hasKeel(s);
  const afford = (s.fuel / s.tuning.fuelBurn) * s.tuning.thrust;
  const rocks = [
    ...rocksNear(s, TUNING.aceSight, TUNING.aceRoom),
    ...heavyNear(s, TUNING.aceSight),
  ];
  const consider = (v: Dir, bonus: number, by: Means = 'thrust', held: Stick | null = null) => {
    // The keel turns the ship for nothing.
    const change = keeled ? Math.max(0, length(v) - length(now)) : length(minus(v, now));
    if (change > afford && by === 'thrust') return;
    const off = minus(v, to);
    const along = dot(off, ahead);
    const aside = Math.sqrt(Math.max(0, dot(off, off) - along * along));
    const miss = aside * weight + Math.abs(along) * TUNING.aceHurry;
    const effort = miss + (by === 'dodge' ? 0 : thrift * change) - bonus;
    if (effort >= least) return;
    const until = by === 'thrust' ? pushedHit(s, v, rocks) : straightHit(s, v, rocks);
    const danger = until < TUNING.aceSight ? TUNING.aceFear / (TUNING.aceHaste + until) : 0;
    const cost = effort + danger;
    if (cost < least) {
      least = cost;
      best = v;
      means = by;
      stick = held;
    }
  };
  // It sticks to its plan unless another is clearly better.
  consider(goal, TUNING.aceLoyalty);
  consider(now, 0);
  consider(to, 0);
  if (dodges && s.dodgeReady === 1 && !s.dodgeWasDown) {
    for (const [x, y] of ROUND) {
      const dir = plus(times(s.right, x), s.up, y);
      const after = plus(now, dodged(s, dir, s.tuning).change);
      const held = { yaw: x, pitch: y, dirX: dir[0], dirY: dir[1], dirZ: dir[2] };
      consider(after, -TUNING.aceDodgePrice, 'dodge', held);
    }
  }
  // A boost goes where the nose already points, and at once.
  if (boosts && s.boostCharges >= 1 && !s.boostWasDown) {
    consider(plus(now, s.nose, s.tuning.boostKick), -TUNING.aceBoostPrice, 'boost');
  }
  s.leg.wisps.forEach((wisp, i) => {
    if (s.wispTaken[i] === 1) return;
    const there = minus(at(wisp), here);
    const until = length(there) / cruise;
    if (until < TUNING.aceTurn || until > TUNING.aceSight || until > time) return;
    if (dot(there, ahead) <= 0) return;
    consider(times(there, 1 / until), thirst * TUNING.aceWisp);
  });
  // Round the way to the ring.
  const beside = unit(cross(Math.abs(ahead[1]) < TUNING.sideOn ? [0, 1, 0] : [1, 0, 0], ahead));
  const above = cross(ahead, beside);
  for (const [x, y] of ROUND) {
    const dir = plus(times(beside, x), above, y);
    for (const change of TUNING.aceChanges) {
      consider(plus(now, dir, change), 0);
      consider(plus(to, dir, change), 0);
    }
  }
  for (const share of TUNING.aceSpeeds) consider(times(to, share), 0);
  return { goal: best, means, stick };
}

/** Roughly how long the ship takes to point its nose along a push. */
function turnSeconds(s: Race, change: Dir): number {
  const ahead = dot(change, s.nose) / (length(change) || 1);
  if (ahead > TUNING.aligned) return 0;
  // A quarter turn for each unit that the cosine is short of one.
  return TUNING.aceTurn + ((1 - ahead) * (PI / 2)) / (s.tuning.turnRate * s.tuning.turnScale);
}

/** Unit steps round a circle, built without trigonometry: each is the one before turned by the same angle. */
const ROUND: [x: number, y: number][] = (() => {
  // Cosine and sine of 1/16 of a turn.
  const c = Math.sqrt(2 + Math.SQRT2) / 2;
  const n = Math.sqrt(2 - Math.SQRT2) / 2;
  const all: [number, number][] = [];
  let x = 1;
  let y = 0;
  for (let i = 0; i < TUNING.aceDirections; i++) {
    all.push([x, y]);
    [x, y] = [x * c - y * n, x * n + y * c];
  }
  return all;
})();

/** A rock on a straight piece of its path: at `p` + `v` * seconds from now, between `from` and `to`. */
interface Mover {
  rock: number;
  reach: number;
  p: Dir;
  v: Dir;
  from: number;
  to: number;
}

/** The rocks that the ship can meet within `sight` seconds, whichever way it turns. */
function rocksNear(s: Race, sight: number, room: number): Mover[] {
  const near: Mover[] = [];
  const here = at(s);
  const far = Math.max(TUNING.cruise, length(velocity(s))) * sight;
  s.leg.rocks.forEach((rock, i) => {
    if (s.rockHit[i] === 1) return;
    const { swing, vx, vy, vz } = rock;
    const reach = rock.radius + s.tuning.radius;
    const p = rockAt(rock, s.t, [0, 0, 0]);
    const v: Dir = [vx, vy, vz];
    const stray = swing
      ? 2 * (length([swing.ax, swing.ay, swing.az]) + length([swing.bx, swing.by, swing.bz]))
      : 0;
    const off = minus(p, here);
    const most = far + reach + room + stray + length(v) * sight;
    if (dot(off, off) > most * most) return;
    if (!swing) {
      near.push({ rock: i, reach, p, v, from: 0, to: sight });
      return;
    }
    const pieces = Math.ceil(sight / TUNING.aceBend);
    const long = sight / pieces;
    let start = p;
    for (let k = 0; k < pieces; k++) {
      const end = rockAt(rock, s.t + (k + 1) * long, [0, 0, 0]);
      const speed = times(minus(end, start), 1 / long);
      const from = k * long;
      near.push({ rock: i, reach, p: plus(start, speed, -from), v: speed, from, to: from + long });
      start = end;
    }
  });
  return near;
}

/** Where a pull is too much for the engine is as good as solid. */
function heavyNear({ leg, tuning }: Race, sight: number): Mover[] {
  return (leg.pulls ?? []).flatMap((p) => {
    const reach = p.near * Math.sqrt(p.pull / (TUNING.aceWeight * tuning.thrust));
    if (reach < p.near) return [];
    return [{ rock: leg.rocks.length, reach, p: at(p), v: [0, 0, 0], from: 0, to: sight }];
  });
}

/** A straight stretch of the way ahead, flown from `from` to `to` seconds from now, starting at `p`. */
interface Stretch {
  p: Dir;
  v: Dir;
  from: number;
  to: number;
}

/** When the ship meets a rock if it has the velocity `v` at once. */
function straightHit(s: Race, v: Dir, among: Mover[]): number {
  return nextHit({ p: at(s), v, from: 0, to: TUNING.aceSight }, TUNING.aceRoom, among).time;
}

/**
 * When it meets one if it turns and pushes until it has the velocity `v`: on as it goes now while it turns,
 * then a bend, taken as short straight stretches, then the new way.
 */
function pushedHit(s: Race, v: Dir, among: Mover[]): number {
  const now = velocity(s);
  const change = minus(v, now);
  if (length(change) === 0) return straightHit(s, v, among);
  const keeled = hasKeel(s);
  const turned = turnSeconds(s, keeled ? v : change);
  const force = keeled ? TUNING.keelShare * s.tuning.keelBite : s.tuning.thrust;
  const pushed = turned + length(change) / force;
  const way: Stretch = { p: at(s), v: now, from: 0, to: turned };
  const goOn = (next: Dir, to: number) => {
    way.p = plus(way.p, way.v, way.to - way.from);
    way.v = next;
    way.from = way.to;
    way.to = to;
  };
  // There is no time to keep the full distance until the ship is on its new way.
  let hit = nextHit(way, TUNING.aceClose, among);
  if (hit.rock >= 0) return hit.time;
  const pieces = Math.ceil((pushed - turned) / TUNING.aceBend);
  for (let i = 1; i <= pieces; i++) {
    goOn(plus(now, change, (i - 0.5) / pieces), lerp(turned, pushed, i / pieces));
    hit = nextHit(way, TUNING.aceClose, among);
    if (hit.rock >= 0) return hit.time;
  }
  goOn(v, Math.max(pushed, TUNING.aceSight));
  return nextHit(way, TUNING.aceRoom, among).time;
}

/** The first rock the ship meets on a stretch, and when. */
function nextHit(
  { p, v, from, to }: Stretch,
  room: number,
  among: Mover[],
): { rock: number; time: number } {
  let rock = -1;
  let time = to;
  for (const m of among) {
    const start = Math.max(from, m.from);
    if (start >= Math.min(time, m.to)) continue;
    const reach = m.reach + room;
    const dx = v[0] - m.v[0];
    const dy = v[1] - m.v[1];
    const dz = v[2] - m.v[2];
    // Where the ship is at `start`, seen from the rock.
    const ax = p[0] + v[0] * (start - from) - m.p[0] - m.v[0] * start;
    const ay = p[1] + v[1] * (start - from) - m.p[1] - m.v[1] * start;
    const az = p[2] + v[2] * (start - from) - m.p[2] - m.v[2] * start;
    const a = dx * dx + dy * dy + dz * dz;
    const b = ax * dx + ay * dy + az * dz;
    const root = b * b - a * (ax * ax + ay * ay + az * az - reach * reach);
    // Moving away already, even from inside the room it likes to leave, is no worry.
    if (root <= 0 || b >= 0) continue;
    const t = start + Math.max(0, (-b - Math.sqrt(root)) / a);
    if (t < time && t <= m.to) {
      time = t;
      rock = m.rock;
    }
  }
  return { rock, time };
}

/** From the middle of a rock to where the ship will pass it, square to its way. */
function awayFrom(s: Race, rock: number): Dir {
  const off = minus(at(s), rockAt(s.leg.rocks[rock]!, s.t, [0, 0, 0]));
  const v = unit(velocity(s));
  const aside = plus(off, v, -dot(off, v));
  return length(aside) > 0 ? aside : cross(v, s.right);
}

/** With the keel out and some speed the stick does not turn the nose but sets how far it leads the way. */
function isSteadied(s: Race): boolean {
  const { leadMost, leadSlow, leadFast } = s.tuning;
  const isFolded = s.keelWait > 0 || s.stall > 0 || s.landing === 'glide' || s.landing === 'bounce';
  if (!hasKeel(s) || isFolded || leadMost <= 0) return false;
  return length(minus(velocity(s), s.gas)) > (leadSlow + leadFast) / 2;
}

/** The stick that holds the nose along `u`, or as near to it as the keel lets it. */
function leadTo(s: Race, u: Dir): Pick<ShipInput, 'pitch' | 'yaw'> {
  const way = unit(minus(velocity(s), s.gas));
  const off = minus(u, way);
  const [above, beside] = [dot(off, s.up), dot(off, s.right)];
  const full = (s.tuning.leadMost * PI) / 180;
  // Behind the ship the stick goes right over.
  const far =
    dot(u, way) < 0 ? 1 / Math.max(TUNING.edge, Math.sqrt(above * above + beside * beside)) : 1;
  return { pitch: (above * far) / full, yaw: (beside * far) / full };
}

/** Turns the nose along a push, and thrusts once it points there. */
export function push(s: Race, way: Dir): ShipInput {
  const { nose, up, right } = s;
  const u = unit(way);
  const ahead = dot(u, nose);
  const above = dot(u, up);
  const beside = dot(u, right);
  // Straight behind there is no nearest way round, so take the pitch.
  const isBehind = ahead < 0 && above * above + beside * beside < 0.01;
  const reach = ahead < 0 ? 1 / Math.max(0.05, Math.sqrt(above * above + beside * beside)) : 1;
  return {
    ...idle(),
    pitch: isBehind ? 1 : TUNING.aim * above * reach - TUNING.damp * s.pitchRate,
    yaw: isBehind ? 0 : TUNING.aim * beside * reach - TUNING.damp * s.yawRate,
    ...(isSteadied(s) ? leadTo(s, u) : {}),
    thrust: ahead > TUNING.aligned,
    dirX: u[0],
    dirY: u[1],
    dirZ: u[2],
  };
}
