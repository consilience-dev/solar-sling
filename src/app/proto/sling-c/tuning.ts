/** What makes one system easy or hard. One row for each system, to be shown and changed by the page. */
export interface Difficulty {
  /** Sideways push of the engine: the ship turns push / sinh(rapidity) radians per real second. 0 = no steering yet. */
  push: number;
  /** Fuel for a real second of push. */
  burn: number;
  /** The tank holds at least this much on entering. 0 = only what the ship brings along. */
  fuelStart: number;
  /** Most boost charges the ship can carry. 0 = no boost yet. */
  boostMax: number;
  /** Rapidity lost by a hit. */
  hitLoss: number;
  /** A release this far off a good way (rad) is bent onto it. */
  bend: number;
  /** Shares of what the best way through pays at MAX, for one, two and three stars. Three also need a clean flight. */
  starShares: number[];
}

const LATER: Difficulty = {
  push: 0.41,
  burn: 4,
  fuelStart: 0,
  boostMax: 3,
  hitLoss: 0.2,
  bend: 0.3,
  starShares: [0.3, 0.55, 0.95],
};
/**
 * Every number of the slingshot prototype's rules. Read at the moment of use and changed freely from the page
 * (`window.__proto.tuning`), so never copy a value out of here at load time. Seconds are real seconds.
 */
export const TUNING = {
  /** One row for each system, and the last one for all that follow. */
  difficulty: [
    // Home. With the engine on, this is where it still turns the ship.
    { ...LATER, fuelStart: 60, boostMax: 0 },
    // Hull, the wall and rocks.
    { ...LATER, boostMax: 0 },
    // Boost, where orbs lie on the board.
    { ...LATER },
  ] as Difficulty[],
  /** The engine is off: no steering and no fuel, as in One More Line. Boost then comes one system earlier. */
  pure: true,
  speed: {
    startW: 0.31,
    minW: 0.2,
    maxW: 5,
    /** 90%, 99%, 99.9% and 99.99% of light speed. */
    rungs: [1.47, 2.65, 3.8, 4.95],
  },
  /** World seconds per real second: `base` times gamma to the power `gammaExp`, at most `max`, and at most `hold` on the line. */
  clock: { base: 1.6, gammaExp: 0.35, max: 2.2, hold: 1.0, easeIn: 0.15, easeOut: 0.3 },
  hold: {
    /** Stage ends, seconds from the grab. */
    white: 0.7,
    gold: 1.4,
    /** The line is at its shortest, and the window has passed once more while the promise was full. */
    red: 2.4,
    /** The line snaps this long after the ship first leaves the window later than `lastFrom`. */
    snapAfter: 0.1,
    lastFrom: 2,
    /** The promise is full from here on. */
    max: 1.8,
    /** Share of the body's value promised at the end of white and of gold. */
    whiteShare: 0.5,
    goldShare: 0.75,
    /**
     * Turns per second in red, from and to. Within these the rules pick the spin that brings the ship through
     * the window while the promise is full, so that every hold has its best moment.
     */
    turns: [1, 1.25],
    /** Slowest and fastest spin right after the grab, turns per second. */
    minTurns: 0.3,
    maxTurns: 0.9,
    /** Shortest and longest climb from that spin to the one in red, seconds. */
    climb: [0.3, 1.4],
    /** What may be made of the spin of the grab to get there. */
    startScale: [0.7, 1.3],
    /** Loss of control after a snap. */
    stun: 0.5,
    /** After a release, before the next grab. */
    cooldown: 0.15,
    /** A shorter hold than this is a slip of the finger: it pays, but does not use the body up. */
    useUpAfter: 0.25,
  },
  window: {
    /** Half width in radians of the arc that pays in full. */
    half: Math.PI / 4,
    /** Share paid at the opposite side. */
    floor: 0.3,
  },
  green: {
    /** How far ahead a release is looked at, world seconds, and in what steps. */
    seconds: 9,
    step: 0.05,
    /** The way has to lead this deep into a ring, as a share of its radius. A ship catches a ring at its very edge. */
    depth: 0.97,
    /** It keeps this far from everything solid and from the ends of the gate, su: more than one step can hide. */
    clear: 0.8,
    /** While it is not green, look only on every this many ticks. A release always looks. */
    every: 3,
    /**
     * A green lasts at least this long, real seconds. To get there the way of the moment before stays open: it is
     * looked for in steps of `fine`, up to `near` to either side of where it was, rad.
     */
    least: 0.12,
    fine: 0.02,
    near: 0.3,
    /** A line without a green at MAX so far holds this much longer: more than a turn, for any way at all to come by. */
    wait: 1.2,
    /** Until then the time left is never shown as less than this, seconds. */
    room: 0.3,
    /** Directions that are tried are this far apart, rad. */
    apart: 0.075,
  },
  /** Value of a body when the system does not say. */
  defaultValue: 0.22,
  boost: {
    /** Rapidity of one charge, times up to `depth` on a short line. */
    kick: 0.05,
    depth: 1.5,
    /** A charge on the line moves the hold this many seconds along, toward MAX and toward the snap. */
    skip: 0.3,
  },
  /** After a wreck the system starts again with at least `retry` pips, or a ship that came in weak would loop. */
  hull: { max: 4, retry: 3 },
  /** Fuel for steering. Drops give what the system says. */
  fuel: { max: 100 },
  hit: {
    /** Seconds in which nothing can hit again. */
    safe: 1.5,
    /** Gap left between the ship and what it bounced off, su. */
    gap: 0.05,
  },
  /** The line stays this much clear of a body's hot zone, su. */
  heatGap: 1.5,
  /** Distance at which the ship takes a pickup, su. */
  pickupReach: 5,
  /** Outside the gate the rim is a wall. Touching it is a hit and throws the ship back in. */
  wall: {
    /** The way back in leads at least this far off the rim, rad. */
    least: 0.45,
    /** It is bent toward a ring: how far ahead that is looked for, world seconds, and in what steps, rad. */
    seconds: 30,
    step: 0.05,
  },
  /** What the systems are laid out from. Read whenever one is built. */
  board: {
    /** Whole width of the gate, degrees: at home, then for each number of rungs crossed. */
    gate: { home: 30, after: [20, 16, 12, 10] },
    /**
     * One row for each system of a trip, one new thing at a time; the last row stays. `fuel`: in the arc on the safe
     * side, the one on the fast side holds 1.75 times that. `boost`: orbs in the arc on the fast side. `rocks`: in all.
     */
    systems: [
      { fuel: 0, boost: 0, rocks: 0 },
      { fuel: 0, boost: 0, rocks: 12 },
      { fuel: 12, boost: 0, rocks: 14 },
      { fuel: 12, boost: 2, rocks: 14 },
    ],
    /** What all worlds of a way pay together, however many there are. */
    pays: { outer: 0.65, inner: 0.95 },
  },
};

export type ProtoTuning = typeof TUNING;

/** The row of system number `index`. */
export function difficultyOf(index: number): Difficulty {
  const { difficulty } = TUNING;
  return difficulty[Math.min(index, difficulty.length - 1)]!;
}
