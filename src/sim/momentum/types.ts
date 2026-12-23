/**
 * What the parts of the momentum flight prototype share. Axes as in today's sim: x right, y up, z forward
 * along the leg, in cu. Directions are unit vectors, never angles or quaternions, because the picture
 * mirrors z.
 *
 * There is one clock, the player's: every rate is per real second. Only the rush along the leg and the
 * drift of the rocks quicken with the pace of the ship. The course clock `t` counts that quickened time.
 */

export type Dir = [x: number, y: number, z: number];

/** `missed`: it reached the far end outside the destination gate. */
export type FlightOutcome = 'arrived' | 'missed' | 'wrecked';

export interface FlightState {
  /** Course clock: a rock is at its start + velocity * t. */
  t: number;
  /** Real seconds since the start. */
  seconds: number;
  x: number;
  y: number;
  z: number;
  /** Side velocity, cu/s. It stays as it is until the ship thrusts, dodges or meets the current. */
  vx: number;
  vy: number;
  /** Speed along the leg, cu per real second. It follows from `w`. */
  vz: number;
  /** Cruising rapidity, now, at the start, and the most so far. */
  w: number;
  entryW: number;
  topW: number;
  nose: Dir;
  up: Dir;
  right: Dir;
  /** The boost meter, 0 to 100. */
  boost: number;
  /** Boost is burning on this tick. */
  thrusting: boolean;
  /** 0 to 1, where 1 is ready. */
  dodgeReady: number;
  hull: number;
  /** Seconds without harm that are left after a hit. */
  invuln: number;
  /** 1 once collected, flown through or hit. The index is the one in the leg. */
  orbTaken: Uint8Array;
  gateTaken: Uint8Array;
  rockHit: Uint8Array;
  /** Counts for the results. */
  hits: number;
  dodges: number;
  flipResets: number;
  gates: number;
  orbs: number;
  boostBurned: number;
  /** Null while flying. */
  outcome: FlightOutcome | null;
}

export interface FlightRock {
  /** Where it is at t = 0. It drifts in a straight line from there. */
  x: number;
  y: number;
  z: number;
  radius: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface FlightOrb {
  x: number;
  y: number;
  z: number;
  big: boolean;
}

/** A ring facing along the leg. */
export interface FlightGate {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface FlightLeg {
  seed: number;
  length: number;
  rocks: FlightRock[];
  orbs: FlightOrb[];
  gates: FlightGate[];
  destination: FlightGate & { name: string };
}

export interface FlightEvent {
  /** `empty`: the last of the boost has just burned. */
  type: 'hit' | 'orb' | 'gate' | 'dodge' | 'flipReset' | 'empty' | 'arrive' | 'miss' | 'wreck';
  /** Which rock, orb or gate. */
  index?: number;
  /** Where it happened. For a dodge: its direction. */
  x?: number;
  y?: number;
  z?: number;
}

/** What the pilot holds down. The sim finds fresh presses of the dodge by itself. */
export interface FlightInput {
  /** Each -1 to 1. +1 is nose up, nose right, and roll to the right (the right wing goes down). */
  pitch: number;
  yaw: number;
  roll: number;
  boost: boolean;
  dodge: boolean;
  /**
   * Which way to dodge, along the leg's own x and y, so that it can follow what the pilot sees with either
   * camera. It needs no particular length. Zero means up.
   */
  dodgeX: number;
  dodgeY: number;
}

/** Every number that shapes the feel. The sim reads them on every tick, so a slider may change them in flight. */
export interface FlightTuning {
  /** Sideways push of the boost with the nose square to the leg, cu/s². */
  thrustSide: number;
  /** Rapidity per second with the nose straight ahead. Backwards takes it away. */
  thrustW: number;
  /** Boost burned per second, of 100. */
  burnRate: number;
  /** Boost that comes back per second while not burning, up to `refillTo`. */
  refillRate: number;
  refillTo: number;
  /** Fastest turn about any axis, rad/s. */
  turnRate: number;
  /** Turning force at full stick, rad/s², and damping with the stick let go, per second. */
  pitchTorque: number;
  yawTorque: number;
  rollTorque: number;
  pitchDamping: number;
  yawDamping: number;
  rollDamping: number;
  /** Scales top rate and torque together, for one slider. */
  turnScale: number;
  /** Share of the side velocity that a coasting ship sheds per second. 0 is true momentum. */
  stabiliser: number;
  /** Side velocity a dodge adds, cu/s, and seconds until the next one. */
  dodgeSpeed: number;
  dodgeSeconds: number;
  /** What a rock costs, in rapidity, and seconds without harm after it. */
  hitW: number;
  invulnSeconds: number;
  /** Passing a rock this close, cu from its surface, readies the dodge. */
  skimMargin: number;
  /** Rapidity for flying through a speed gate. */
  gateW: number;
  smallOrb: number;
  bigOrb: number;
  /** How near the ship must come to an orb, cu. */
  smallOrbReach: number;
  bigOrbReach: number;
  /** Past this far from the axis a current carries the ship back in, cu. */
  softWall: number;
}
