import type { Dir, Point, Ship } from '../flight/index';

/**
 * Flight at the light size, where 600 cu a second is the speed of light. Axes are x right, y up, z forward, in cu, in
 * the frame of the planet. Everything runs on the ship's own clock.
 */
export interface LightShip extends Point {
  /** Speed in shares of light speed times the stretch factor, by axis. Thrust adds to this without limit. */
  ux: number;
  uy: number;
  uz: number;
  /** How the hands turn it: a ship of `sim/flight` that never moves. Its `nose` is in the ship's own frame. */
  hands: Ship;
  /** The ship's clock, and the clock of someone at rest beside the planet, s. */
  seconds: number;
  outside: number;
  /** The main engine and the jets at the nose, 0 to 1. */
  thrust: number;
  reverse: number;
}

export interface LightInput {
  /** Each -1 to 1, about the ship's own axes: nose up, nose right, right wing down. */
  pitch: number;
  yaw: number;
  roll: number;
  /** 0 to 1. */
  thrust: number;
  reverse: number;
}

export interface LightTuning {
  /** Speed of light on this map, cu/s. */
  light: number;
  /** Push along the nose and of the jets against it, as the crew feels it, cu/s². */
  thrust: number;
  reverse: number;
}

/** A round thing to stay clear of. */
export interface YardBody extends Point {
  id: string;
  name: string;
  radius: number;
  look: string;
  /** In radii of the body, with the unit vector square to them. */
  rings?: { inner: number; outer: number; axis: Dir };
}

/** A flat hoop square to z. It is flown through toward larger z. */
export interface YardGate extends Point {
  radius: number;
}

/** A map at the light size, as plain data. */
export interface Yard {
  id: string;
  version: number;
  name: string;
  kmPerCu: number;
  start: Point;
  /** Unit vector from the planet to its sun. */
  sun: Dir;
  bodies: readonly YardBody[];
  /** In the order in which they are flown. The last one ends the flight. */
  gates: readonly YardGate[];
}

export type YardEvent =
  | { type: 'gate'; gate: number; isTaken: boolean; level: number }
  | { type: 'touch'; body: number }
  | { type: 'done' };

export interface YardFlight {
  yard: Yard;
  ship: LightShip;
  /** The gate to fly through now. Equal to the number of gates when the flight is over. */
  next: number;
  /** For each gate flown past: whether it was taken. */
  taken: boolean[];
  touches: number;
  topLevel: number;
  isDone: boolean;
}

/** A flight past a black hole without spin at the middle of the map. The ship's `ux`, `uy`, `uz` are along the map. */
export interface HolePass {
  /** Radius of the horizon, cu. */
  horizon: number;
  ship: LightShip;
  topLevel: number;
  /** The closest that it came, horizon radii. */
  nearest: number;
  /** How far its way has turned so far, degrees, to the left. */
  turned: number;
  end: 'past' | 'caught' | null;
}
