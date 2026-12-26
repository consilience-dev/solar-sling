import type { Point, ShipEvent, ShipInput, ShipTuning, Store } from '../../flight/index';
import type { MapTuning, Target, Visitor, WorldMap } from '../../map/index';

/**
 * The ring race: rings in the order of a course, and a par. There are two speeds. The stream carries the
 * ship, the rings and the rocks together at the cruise rapidity `w`, which only rings, skims and hits change. The
 * velocity of the ship is how it moves among them, and no rule here reads it.
 */

export type RaceOutcome = 'arrived' | 'wrecked';

/** A ring. The race takes each once. */
export interface Ring extends Target {
  /** Off the course and worth its rapidity, but not needed for the star of the rings. */
  isBonus?: boolean;
}

export interface RaceCourse extends WorldMap {
  seed: number;
  gates: Ring[];
  /** One that `isShut` opens only once every ring that is not a bonus is taken. */
  destination: Target & {
    name: string;
    isShut?: boolean;
    /** A buoy to stop at, and not a gate: the flight ends once the ship is within its radius, slower than this, cu/s. */
    rest?: number;
  };
  /** The speed along z that ships enter this course with, cu/s. Without it, the one of the tuning. */
  entrySpeed?: number;
  /** A hit costs speed and is counted, but takes nothing off the hull, so nothing ends the flight but the gate. */
  isSafe?: boolean;
  /** Seconds to beat for a star. Ring chains take their time from it, so a course without one has none. */
  par?: number;
}

/**
 * Why the way back to the last ring is offered. `missed`: the ship went past the next ring, until it takes it after
 * all. `away`: it flies away from it, far off. `empty`: it crawls on an empty tank.
 */
export type Offer = 'missed' | 'away' | 'empty';

/** What the page and the view read of a race. */
export interface RaceState extends Omit<Visitor, 'leg' | 'tuning' | HandState> {
  /** Cruise rapidity of the stream, now, at the start, and the most so far. Rings raise it, hits lower it. */
  w: number;
  entryW: number;
  topW: number;
  hull: number;
  /** Counts for the results. */
  hits: number;
  /** How often the ship went back to its last ring, and the seconds that this has put on the clock. */
  returns: number;
  penalty: number;
  /** The way back works only while this says why it is offered. */
  offer: Offer | null;
  /** Rocks that burst on the field of a dodge. */
  rocksBroken: number;
  /** How often the charge came back: from a skim, a glide or a broken rock, and from a ring. */
  flipResets: number;
  gateResets: number;
  /** Rocks passed close by, belly first. */
  skims: number;
  /** Close passes that gave nothing back because the underside was turned away. */
  nearMisses: number;
  gates: number;
  /** Rings taken one soon after another: how many in the chain that lives now, how long it still lives, s. */
  chain: number;
  chainLeft: number;
  longestChain: number;
  /** Null while flying. */
  outcome: RaceOutcome | null;
}

/** What only the rules need. */
type HandState =
  | 'pitchRate'
  | 'yawRate'
  | 'rollRate'
  | 'dodgeWasDown'
  | 'keelWait'
  | 'travel'
  | 'finOpen'
  | 'leadWait'
  | 'dodgeSafe'
  | 'boostWasDown'
  | 'hangV'
  | 'goal'
  | 'slingWasDown'
  | 'landing'
  | 'landed'
  | 'landedAt'
  | 'skimmed';

/** Where a ship goes back to: the last ring it took, or the start, and what it had in store there. */
export interface Mark extends Point, Store {
  /** Which ring. -1 is the start. */
  ring: number;
}

/** What a race asks of a pilot besides flying. */
export interface RaceInput extends ShipInput {
  /** Held for `backHold`: the ship goes back to the last ring it took. */
  back?: boolean;
}

/** A race in progress. The page and the view need only the `RaceState` part and `events`. */
export interface Race extends RaceState, Pick<Visitor, HandState> {
  leg: RaceCourse;
  tuning: RaceTuning;
  /** Null until the first step. */
  mark: Mark | null;
  /** Seconds for which the button to go back is held by now, or -1 once it has worked. */
  backHeld: number;
  /** It crossed the plane of the next ring outside it, and the seconds for which it flies away from it by now. */
  hasPassed: boolean;
  awayFor: number;
  /** What happened on the last step. */
  events: RaceEvent[];
}

type SlingEvent<Type> = Extract<ShipEvent, { type: Type }>;

export interface RaceEvent {
  /**
   * `break`: a rock burst on the field of a dodge, unlike a `hit`.
   * `empty`: the last of the fuel has just burned. `dodgeEmpty`: a press of the dodge without a charge.
   * `dodgeReady`: the charge came back by distance flown. `flipReset`: a gate or a rock gave it back.
   * `skim`: a rock was passed close by, belly first. `skimBoost`: that gave a boost, as the charge was there.
   * `chainGrow`: a second ring or a later one of a chain, `chainBreak`: such a chain ran out of time.
   * `nearMiss`: a rock was passed close by with the underside turned away.
   * `sling`: its anchor holds, there. `slingEnd`: it is in again. `slingNo`: a press threw nothing.
   * `glide`: the ship has landed on its field and glides on a surface. `bounce`: the field threw it back.
   * `back`: the ship was set back to a ring, or to the start, which has no `index`.
   * `mistIn`, `mistOut`: the ship entered or left the mist.
   */
  type:
    | 'hit'
    | 'break'
    | 'wisp'
    | 'orb'
    | 'gate'
    | 'chainGrow'
    | 'chainBreak'
    | 'boost'
    | 'dodge'
    | 'stall'
    | 'sling'
    | 'slingEnd'
    | 'slingNo'
    | 'glide'
    | 'bounce'
    | 'dodgeEmpty'
    | 'dodgeReady'
    | 'flipReset'
    | 'skim'
    | 'skimBoost'
    | 'nearMiss'
    | 'mistIn'
    | 'mistOut'
    | 'mire'
    | 'empty'
    | 'back'
    | 'arrive'
    | 'wreck';
  /** Which rock, wisp, orb or gate. */
  index?: number;
  /** For a glide, a bounce, and a hit that was not on a rock: which surface. */
  surface?: number;
  /** Where it happened. For a boost or a dodge: its direction. */
  x?: number;
  y?: number;
  z?: number;
  /** For a hit: how fast the ship came straight at the thing, cu/s. */
  speed?: number;
  /** For a dodge: the speed against it that it took away, cu/s. */
  removed?: number;
  /** For a gate or a skim: the rapidity it gave. */
  gain?: number;
  /** For the events of a chain: its rings. */
  chain?: number;
  /** For a flip reset: what gave the charge back. For the end of a sling: what ended it. */
  cause?: 'gate' | 'skim' | 'glide' | 'break' | SlingEvent<'slingEnd'>['cause'];
  /** For a sling that was not thrown. */
  why?: SlingEvent<'slingNo'>['why'];
}

export interface RaceTuning extends ShipTuning, MapTuning {
  /** Going back to the last ring: how long the button is held for it, s, and the seconds it puts on the clock. */
  backHold: number;
  backCost: number;
  /** It is offered at once to a ship that crosses the plane of the next ring outside it, this near to it, cu, and is flying away from it, */
  backNear: number;
  /** to one that flies away from it for so long, s, and is farther from it than this, cu, */
  backAway: number;
  backFar: number;
  /** and to one with an empty tank that is slower than this, cu/s. */
  backSlow: number;
  /** A ring gives the charge of the dodge back too. A belly skim always does. */
  gateReset: boolean;
  /** Rapidity for a belly skim, once per rock. None by default: a rock is no reason to go faster. */
  skimW: number;
  /** Boosts for a belly skim that finds the charge still there. */
  skimBoosts: number;
  /** What a hit costs, in rapidity. */
  hitW: number;
  /** Rapidity for flying through a ring, without chains. */
  gateW: number;
  /** Rings taken soon after each other form a chain: the first is worth `chainW`, each later one a step more. */
  ringChain: boolean;
  chainW: number;
  chainStep: number;
  /** A chain lives this share of par ÷ (rings + 1) after each ring. */
  chainShare: number;
}
