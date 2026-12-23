/**
 * What the rules, the systems and the page of the slingshot prototype share.
 * Change it only by telling the threads that build the other parts.
 */
import type { SystemSpec, TransitState } from '@/contracts';

/* ---------- a system (built by systems/) ---------- */

export interface Gate {
  /** Where the middle of the gate sits on the rim, seen from the centre: rad from +y, positive toward +x. */
  bearing: number;
  /** Half its width along the rim, rad. About 20 degrees. */
  half: number;
  /** Name of the next stop, written on the gate. */
  name: string;
}

export interface BodyExtra {
  /** Its place in the layout, for labels and tests. The rules do not read it. */
  role?: 'start' | 'outer' | 'inner' | 'return' | 'star';
  /** Rapidity gained for a MAX release inside the window. 0 = only turns the ship. */
  value: number;
  /**
   * Fixed middle of the release window, as a bearing. Leave it out for a body that moves: then it is the
   * direction of the body's motion. A body at rest needs it.
   */
  aim?: number;
}

/**
 * A plain SystemSpec plus what contracts v7 lacks. What the rules read from the spec:
 * - `radius`, and `bodies` with orbit, radius, collide, anchor, heat. A `heat` zone is the hot zone: touching
 *   its edge is a hit, `rate` does not matter. Any `collide` but 'none' is solid. `damage`, `scoop`, `spin`,
 *   `decay` and `fields` are ignored.
 * - `hazards` of kind 'belt' only. Every rock is solid and stays where it is after a hit.
 * - `pickups` of kind 'fuel' (a drop, `amount` of fuel) and 'boost' (an orb, `amount` of charges).
 * - `entryLanes` is ignored in favour of `entry`.
 */
export interface ProtoSystem {
  spec: SystemSpec;
  /** Where the system is, for "where you are" and the start card. */
  name: string;
  /** The ship enters at (offset, -sqrt(R^2 - offset^2)), flying along `bearing`. */
  entry: { offset: number; bearing: number };
  gate: Gate;
  /** By body index, one for each body. null = cannot be held. */
  bodies: (BodyExtra | null)[];
  /** Body indices of one good way through, in order, for the look before the start. */
  route?: number[];
  /** Rapidity gained on the way that pays most, letting go at MAX at every world, without boosts. */
  best?: number;
  /** True for the home system: a hit costs speed, never hull. */
  safe: boolean;
}

/* ---------- the run ---------- */

/** What goes from one system to the next. */
export interface RunState {
  /** Number of the system the ship is in or enters next, from 0. */
  system: number;
  w: number;
  hull: number;
  /** 0 to 100. */
  fuel: number;
  /** Boost charges. Orbs are the only source. */
  boost: number;
  /** Systems that had to be flown again. */
  wrecks: number;
  /** Rungs crossed so far, 0 to 4. A rung stays crossed when the ship slows down again. */
  rungs: number;
  topW: number;
  /** Stars earned in each system so far. */
  stars: number[];
  /** Real seconds played. */
  seconds: number;
}

/* ---------- the rules (sim/) ---------- */

export interface ProtoInput {
  /** Hold to grab, let go to sling. May be held before the ship reaches a ring. */
  hold: boolean;
  /** Every new press fires one charge. */
  boost: boolean;
  /** -1 to 1, +1 turns clockwise. Only off the line, and it burns fuel. */
  steer: number;
  /** For the lesson: a release in this tick pays as MAX inside the window, wherever and whenever it comes. */
  payInFull?: boolean;
}

export type HoldStage = 'white' | 'gold' | 'red';
export type HitCause = 'body' | 'hot' | 'rock' | 'wall';

/** What happened in the last tick. The page and the sound live off these. */
export type ProtoEvent =
  | { type: 'grab'; body: number; used: boolean }
  /** The hold reached gold or red. */
  | { type: 'stage'; stage: HoldStage }
  /** The promise is full. */
  | { type: 'max' }
  /** `from` and `to` are rapidities. `max`: let go at MAX inside the window. */
  | {
      type: 'release';
      body: number;
      from: number;
      to: number;
      stage: HoldStage;
      inWindow: boolean;
      max: boolean;
    }
  | { type: 'snap'; body: number; lost: number }
  /** `body` is -1 for the wall. */
  | {
      type: 'hit';
      cause: HitCause;
      body: number;
      from: number;
      to: number;
      hull: number;
      x: number;
      y: number;
    }
  /** `added` is what fitted, `total` what the ship has now. */
  | {
      type: 'pickup';
      kind: 'fuel' | 'boost';
      id: number;
      added: number;
      total: number;
      x: number;
      y: number;
    }
  /** A pickup met with nothing free to put it in. It stays where it is. Told once for each pass. */
  | { type: 'full'; kind: 'fuel' | 'boost'; id: number; x: number; y: number }
  /** A charge was fired: `dw` went straight into the speed, or on the line into the promise. */
  | { type: 'boost'; dw: number; onLine: boolean; left: number }
  | { type: 'fuelEmpty' }
  /** `rung` counts from 1 (90%) to 4 (99.99%). */
  | { type: 'rung'; rung: number }
  | { type: 'gate'; stars: number; from: number; to: number }
  | { type: 'over' };

export interface SpinPlan {
  from: number;
  turns: number;
  red: number;
  climb: number;
}

/** Everything about the hold, for drawing. Valid while `mode` is Tethered. */
export interface HoldState {
  /** Seconds since the grab, plus what boosts skipped. Stage ends are in TUNING.hold. */
  time: number;
  stage: HoldStage;
  /** Rapidity the ship leaves with if it lets go now inside the window. Never falls during a hold. */
  promise: number;
  /** The same for letting go right here: all of it on green and in the window, less elsewhere. */
  pays: number;
  inWindow: boolean;
  /** Middle of the window as an angle around the body, rad from +x. Its half width is TUNING.window.half. */
  windowAngle: number;
  /** True when this body has paid already: the hold only turns the ship, and pays boosts. */
  used: boolean;
  /** True from MAX on. */
  full: boolean;
  /** Second on this scale at which the line snaps: just after the last pass through the window. */
  snapAt: number;
  /** Real seconds until the line snaps, which stand still where it waits for a green, and from grab to snap. A boost changes both. */
  left: number;
  length: number;
  /** Rapidity that boosts have added to the promise. */
  kick: number;
  /**
   * Green: letting go right now pays the whole promise, inside the window or not, and carries the ship to this body, whose ring has not paid yet,
   * or through the gate, with nothing in the way. null = not green.
   * After a whole turn without any of that it leads to a used ring too (`used` tells): a way out of a dead end.
   * `bearing` then points down that way, up to `bend` of the difficulty off the tangent, and more where green would be too short.
   */
  leadsTo: number | 'gate' | null;
  /** Radians turned since the last green, or since the grab. */
  sinceGreen: number;
  /** True once green has come at MAX. The line does not snap before, for at most TUNING.green.wait seconds. */
  hadGreen: boolean;
  /** Real seconds for which it has been green without a break. */
  greenFor: number;
  /** Length of the line at the grab. */
  startRadius: number;
  /** The spin: from `turns` at hold second `from` it climbs to `red` within `climb` seconds. */
  spin: SpinPlan;
}

/**
 * The built TransitState, so that the existing painter can draw it, plus the prototype's own numbers.
 * One step is 1/120 REAL second: the clock that speeds the world up is inside the rules, so the page must not
 * scale time again. `t` is the world's time. While held, `w` stays the speed of the grab and (px, py) and
 * `bearing` point where a release would send the ship. `res` holds hull, fuel and boost charges;
 * the other resources stay 0. `stun` and `invuln` are the real seconds left.
 * `events` still carries the built events that fit, for the painter's effects; `log` has the prototype's own.
 */
export interface ProtoState extends TransitState {
  system: ProtoSystem;
  /** The run as it was on entering this system. */
  run: RunState;
  hold: HoldState;
  /** Turns per real second around the held body. */
  turns: number;
  /** World seconds per real second right now. */
  clock: number;
  /** Hits taken in this system. Three stars need none. */
  hits: number;
  /** Rapidity at the entry. */
  wEntry: number;
  topW: number;
  rungs: number;
  /** 1 for every body that has paid. */
  used: Uint8Array;
  /** The pickup the ship is passing with a full tank, or -1. */
  passing: number;
  log: ProtoEvent[];
}
