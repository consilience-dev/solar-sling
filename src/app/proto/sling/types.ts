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
 * - `pickups`: kind 'boost' is an orb, kind 'hull' a repair orb. `amount` is ignored.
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
  /** Ids of the pickups that fill the meter. Every other 'boost' pickup is a small orb. */
  bigOrbs: number[];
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
  boost: number;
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
  boost: boolean;
  /** -1 to 1, +1 turns clockwise. Only off the line. */
  steer: number;
}

export type HoldStage = 'white' | 'gold' | 'red';
export type HitCause = 'body' | 'hot' | 'rock';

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
  /** `added` is what fitted into the meter. */
  | { type: 'orb'; id: number; big: boolean; added: number; x: number; y: number }
  | { type: 'repair'; id: number; hull: number; x: number; y: number }
  | { type: 'boostStart' }
  /** `empty`: the meter ran out, the key may still be down. */
  | { type: 'boostEnd'; empty: boolean }
  /** `rung` counts from 1 (90%) to 4 (99.99%). */
  | { type: 'rung'; rung: number }
  /** The current at the rim has caught the ship and turns it back. */
  | { type: 'rim' }
  | { type: 'gate'; stars: number; from: number; to: number }
  | { type: 'over' };

/** Everything about the hold, for drawing. Valid while `mode` is Tethered. */
export interface HoldState {
  /** Seconds on the hold's own scale: twice as fast while boosting. Stage ends are in TUNING.hold. */
  time: number;
  stage: HoldStage;
  /** Rapidity the ship leaves with if it lets go now inside the window. Never falls during a hold. */
  promise: number;
  /** The same for letting go right here. */
  pays: number;
  inWindow: boolean;
  /** Middle of the window as an angle around the body, rad from +x. Its half width is TUNING.window.half. */
  windowAngle: number;
  /** True when this body has paid already: the hold only turns the ship. */
  used: boolean;
  /** Length of the line and turns per second at the grab. */
  startRadius: number;
  startTurns: number;
}

/**
 * The built TransitState, so that the existing painter can draw it, plus the prototype's own numbers.
 * One step is 1/120 REAL second: the clock that speeds the world up is inside the rules, so the page must not
 * scale time again. `t` is the world's time. While held, `w` stays the speed of the grab and (px, py) and
 * `bearing` point where a release would send the ship. `res.hull` is the hull; the other resources stay 0.
 * `events` still carries the built events that fit, for the painter's effects; `log` has the prototype's own.
 */
export interface ProtoState extends TransitState {
  system: ProtoSystem;
  /** The run as it was on entering this system. */
  run: RunState;
  hold: HoldState;
  /** 0 to 100. */
  boost: number;
  /** True while boost burns. */
  burning: boolean;
  /** Turns per real second around the held body. */
  turns: number;
  /** World seconds per real second right now. */
  clock: number;
  /** Rapidity at the entry. */
  wEntry: number;
  topW: number;
  rungs: number;
  /** 1 for every body that has paid. */
  used: Uint8Array;
  /** True while the current at the rim turns the ship. */
  inRim: boolean;
  log: ProtoEvent[];
}
