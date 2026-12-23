/**
 * Every number of the slingshot prototype's rules. Read at the moment of use and changed freely from the page
 * (`window.__proto.tuning`), so never copy a value out of here at load time. Seconds are real seconds.
 */
export const TUNING = {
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
    /** The way has to lead this deep into a ring, as a share of its radius. */
    depth: 0.9,
    /** A release this far off a good way (rad) is bent onto it, which keeps green on for long enough to react. */
    assist: 0.3,
    /** While it is not green, look only on every this many ticks. A release always looks. */
    every: 3,
    /** Directions tried on each side. */
    tries: 4,
  },
  /** Value of a body when the system does not say. */
  defaultValue: 0.22,
  boost: {
    /** Charges on entering every system, and the most the ship carries. */
    charges: 3,
    /** Rapidity of one charge, times up to `depth` on a short line. */
    kick: 0.05,
    depth: 1.5,
    /** A charge on the line moves the hold this many seconds along, toward MAX and toward the snap. */
    skip: 0.3,
  },
  hull: { max: 4 },
  /** Fuel for steering. Drops give what the system says. */
  fuel: { start: 60, max: 100 },
  hit: {
    loss: 0.2,
    /** Seconds in which nothing can hit again. */
    safe: 1.5,
    /** Gap left between the ship and what it bounced off, su. */
    gap: 0.05,
  },
  /** The line stays this much clear of a body's hot zone, su. */
  heatGap: 1.5,
  /** Distance at which the ship takes a pickup, su. */
  pickupReach: 5,
  /** Rapidity gained between entry and gate for one, two and three stars. */
  stars: [0.25, 0.5, 0.8],
  /**
   * The current inside the rim flows to the gate and takes a drifting ship along: how deep it is, su, how hard
   * it turns the ship, radians per second, and how much it adds to its way, su per second. Steering or
   * grabbing a ring gets the ship out of it.
   */
  rim: { depth: 16, turn: 7, flow: 60 },
  steer: {
    /** Radians per world second at rest, and how much rapidity weakens it. */
    rate: 1.6,
    mass: 0.3,
    /** Fuel for a turn of one radian. The same at every speed, or the fast would pay twice for a slow turn. */
    fuel: 3,
    /** With an empty tank the ship still turns, free, at this share of the rate. */
    dry: 0.4,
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
