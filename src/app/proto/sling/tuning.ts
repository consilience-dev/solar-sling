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
  clock: { base: 1.25, gammaExp: 0.35, max: 2.2, hold: 1.0, easeIn: 0.15, easeOut: 0.3 },
  hold: {
    /** Stage ends, seconds from the grab. The line snaps at the end of red. */
    white: 0.7,
    gold: 1.4,
    red: 2.4,
    /** The promise is full from here on. */
    max: 1.8,
    /** Share of the body's value promised at the end of white and of gold. */
    whiteShare: 0.5,
    goldShare: 0.75,
    /** Turns per second in red. The spin climbs to it from the speed of the grab. */
    turns: 1.15,
    /** Slowest and fastest spin right after the grab, turns per second. */
    minTurns: 0.3,
    maxTurns: 1.15,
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
  /** Value of a body when the system does not say. */
  defaultValue: 0.22,
  boost: {
    max: 100,
    start: 33,
    burn: 33,
    /** Rapidity per second off the line. */
    push: 0.08,
    /** How much faster the hold runs. */
    wind: 2,
    small: 12,
    big: 100,
  },
  hull: { max: 4, repair: 1 },
  hit: {
    loss: 0.2,
    /** Seconds in which nothing can hit again. */
    safe: 1.5,
    /** Gap left between the ship and what it bounced off, su. */
    gap: 0.05,
  },
  /** The line stays this much clear of a body's hot zone, su. */
  heatGap: 1.5,
  /** Distance at which the ship takes an orb, su. */
  orbReach: 5,
  /** Rapidity gained between entry and gate for one, two and three stars. */
  stars: [0.25, 0.5, 0.8],
  /** The current inside the rim: how deep it is, su, and how hard it turns the ship, radians per second. */
  rim: { depth: 16, turn: 7 },
  /** Radians per second at rest, and how much rapidity weakens it. */
  steer: { rate: 0.9, mass: 0.35 },
};

export type ProtoTuning = typeof TUNING;
