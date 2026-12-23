/**
 * A ghost: one recorded flight. This part knows a ship, the names of what its pilot holds and of what happened,
 * and what none of those names mean: not a ring, not a rock, not a score, and not which game it is. Everything is
 * kept in whole numbers, in the units of `UNITS`, so that a run written as a code and read back is the same run
 * to the last digit.
 */

/** What a pilot can hold: sticks, each -1 to 1, and buttons. The order is that of the numbers in `hands`. */
export interface HandNames {
  axes: string[];
  buttons: string[];
}

export interface Held {
  axes: number[];
  buttons: boolean[];
}

/** Where a ship is, what it does and which camera its pilot looks through. */
export interface GhostShip {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  nose: Readonly<Vec>;
  up: Readonly<Vec>;
  thrusting: boolean;
  stalled: boolean;
  freeCam: boolean;
}

export type Vec = [x: number, y: number, z: number];

/** Something that happened. Names, here and elsewhere, are plain letters, see `isName`. */
export interface GhostEvent {
  /** The step of the flight after which it had happened. */
  step: number;
  name: string;
  /** Which one, or how many. 0 for an event without such a number. */
  index: number;
  /** The direction of an event that has one, in hundredths, and else all 0. */
  way: Vec;
}

/** Who flew it. The place in this list is what a run code holds, so only ever add at its end. */
export const RUNGS = ['player', 'cadet', 'pilot', 'ace', 'legend'] as const;
export type Rung = (typeof RUNGS)[number];

export interface GhostPilot {
  /** Somebody else may have written it. Show it as text, never as HTML. */
  name: string;
  rung: Rung;
  /** Seconds since 1970, or 0 when it is not known. */
  when: number;
}

/** All that it takes to build the course again. */
export interface GhostCourse {
  /** What builds it: a generator, or `track` for one that was built by hand. */
  kind: string;
  /** Which one: the name of a track, or the seed of a generator written out. Letters, digits and dashes. */
  id: string;
  /** Of the track or the generator. */
  version: number;
  options: Setting[];
  /** A stamp of what was built, so that a changed generator is noticed. */
  stamp: number;
}

/** One setting of the flight model or option of a course, by its name. */
export type Setting = [name: string, value: number | boolean | string];

export interface GhostRules {
  /** The version of the rules, and a stamp of the flight model. */
  version: number;
  model: number;
  /** Every setting that the flight began with. */
  settings: Setting[];
  /** They did not all stay so: a flight for practice, neither a best nor a ghost to race, nor to be proven. */
  changed: boolean;
}

/** Where a ship was, sample by sample. A ship that is still flying has a `track` and `steps` that grow. */
export interface Track {
  /** How long it is, in steps of the model. */
  steps: number;
  /** `STRIDE` numbers for each sample: position, velocity, nose, up, flags. */
  track: ArrayLike<number>;
}

export interface GhostRun extends Track {
  pilot: GhostPilot;
  course: GhostCourse;
  rules: GhostRules;
  track: Int32Array;
  handNames: HandNames;
  /** The step from which each entry of `hands` was held, rising from 0. */
  handsFrom: Int32Array;
  /** For each entry a number for every axis, and then one for all the buttons. */
  hands: Int32Array;
  /** In the order they happened. */
  events: GhostEvent[];
}
