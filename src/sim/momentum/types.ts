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
  /** Side velocity, cu/s. It stays as it is until the ship pushes, dodges, is hit or meets the soft wall. */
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
  /** 0 to `maxFuel`. Pushing burns it. */
  fuel: number;
  /** Whole charges, one per boost. */
  boostCharges: number;
  engine: FlightEngine;
  /** The push of this step along the leg's axes, at most 1 long. All zero while coasting. */
  push: Dir;
  /** The ship is pushing. */
  thrusting: boolean;
  /** Seconds left of the rush ahead that follows a boost. */
  surge: number;
  /** The one charge that a dodge or a stall spends: 1 is ready, and less is how much of it has come back. */
  dodgeReady: number;
  /** Seconds left of a stall, 0 when there is none. The hang itself begins `stallDelay` after the press. */
  stall: number;
  /** The underside faces a rock within twice `skimMargin` that has not been passed yet. */
  bellyNear: boolean;
  hull: number;
  /** Seconds without harm that are left after a hit. */
  invuln: number;
  /** 1 once collected, flown through or hit. The index is the one in the leg. */
  wispTaken: Uint8Array;
  orbTaken: Uint8Array;
  gateTaken: Uint8Array;
  rockHit: Uint8Array;
  /** Counts for the results. */
  hits: number;
  dodges: number;
  stalls: number;
  /** Side velocity that dodges and stalls have taken away, cu/s. */
  driftRemoved: number;
  /** How often the charge came back: from a rock passed belly first, from a speed gate, by distance flown. */
  flipResets: number;
  gateResets: number;
  distanceResets: number;
  /** Close passes that gave nothing back because the underside was turned away. */
  nearMisses: number;
  gates: number;
  wisps: number;
  orbs: number;
  boosts: number;
  fuelBurned: number;
  /** Seconds flown without fuel. */
  emptySeconds: number;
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

/** A fuel wisp, or a boost orb worth one charge. */
export interface FlightPickup {
  x: number;
  y: number;
  z: number;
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
  wisps: FlightPickup[];
  orbs: FlightPickup[];
  gates: FlightGate[];
  destination: FlightGate & { name: string };
}

export interface FlightEvent {
  /**
   * `empty`: the last of the fuel has just burned. `dodgeEmpty`: a press of the dodge without a charge.
   * `dodgeReady`: the charge came back by distance flown. `flipReset`: a gate or a rock gave it back.
   * `skimBoost`: a belly skim gave a boost, because the charge was still there.
   * `nearMiss`: a rock was passed close by and gave nothing back.
   */
  type:
    | 'hit'
    | 'wisp'
    | 'orb'
    | 'gate'
    | 'boost'
    | 'dodge'
    | 'stall'
    | 'dodgeEmpty'
    | 'dodgeReady'
    | 'flipReset'
    | 'skimBoost'
    | 'nearMiss'
    | 'empty'
    | 'arrive'
    | 'miss'
    | 'wreck';
  /** Which rock, wisp, orb or gate. */
  index?: number;
  /** Where it happened. For a boost or a dodge: its direction. */
  x?: number;
  y?: number;
  z?: number;
  /** For a dodge: the side velocity against it that it took away, cu/s. */
  removed?: number;
  /** For a flip reset: what gave the charge back. */
  cause?: 'gate' | 'skim';
  /** For a near miss: the underside did face the rock, but there was nothing to fill up. */
  belly?: boolean;
}

/**
 * How the hands become a push. `rocket`: pitch, yaw and roll turn the ship, and thrust pushes along its nose.
 * `drive`, the gravity drive: a held direction is itself a push that way, thrust adds one straight ahead, and
 * the ship only banks. It may change at any moment.
 */
export type FlightEngine = 'rocket' | 'drive';

/**
 * How the held stick becomes the direction of a dodge. `ship`: along the ship's own roof and wings, so that
 * roll matters. `screen`: along `dirX` and `dirY`. The gravity drive always uses `screen`.
 */
export type DodgeFrame = 'ship' | 'screen';

/** What the pilot holds down. The sim finds fresh presses of boost and dodge by itself. */
export interface FlightInput {
  engine: FlightEngine;
  /** Each -1 to 1, about the ship's own axes: nose up, nose right, and roll right (right wing down). */
  pitch: number;
  yaw: number;
  roll: number;
  /**
   * The held direction across the leg (x right, y up) as the player sees it with either camera, each -1 to 1.
   * The gravity drive follows it, and so does a dodge in the `screen` frame.
   */
  dirX: number;
  dirY: number;
  /** Held: pushes and burns fuel. */
  thrust: boolean;
  /** Pressed: spends a charge on a shove along the push direction, or ahead when nothing is held. */
  boost: boolean;
  /** Pressed: spends the charge on a dodge the held way, or on a stall with no way held. */
  dodge: boolean;
}

/** Every number that shapes the feel. The sim reads them on every tick, so a slider may change them in flight. */
export interface FlightTuning {
  /** Sideways push when it points square to the leg, cu/s². */
  thrustSide: number;
  /** Rapidity per second when it points straight ahead. Backwards takes it away. */
  thrustW: number;
  /** Fuel per second of full push. */
  fuelBurn: number;
  startFuel: number;
  maxFuel: number;
  wispFuel: number;
  startCharges: number;
  maxCharges: number;
  /** A boost: side velocity, cu/s, or rapidity, by where it points. */
  boostSide: number;
  boostW: number;
  /** A boost straight ahead also rushes the ship by this share of its speed, fading out over so many seconds. */
  surge: number;
  surgeSeconds: number;
  /** Fastest turn about any axis, rad/s. */
  turnRate: number;
  /** Turning force at full stick, rad/s², and damping with the stick let go, per second. */
  pitchTorque: number;
  yawTorque: number;
  rollTorque: number;
  pitchDamping: number;
  yawDamping: number;
  rollDamping: number;
  /** The share of the roll's damping that stays with the stick held right over. 1 is Rocket League's. */
  rollDampingHeld: number;
  /** Scales top rate and torque together, for one slider. */
  turnScale: number;
  /** 0 to 1: how firmly a coasting ship stops drifting sideways. 0 is true momentum. */
  stabiliser: number;
  dodgeFrame: DodgeFrame;
  /** Side velocity that a dodge adds, and the most it first takes away of what opposes it, cu/s. */
  dodgeKick: number;
  dodgeCut: number;
  /** A stick held less far than this, 0 to 1, has no direction: the press is a stall. */
  dodgeMinStick: number;
  /** The charge comes back after so many cu along the leg from where it was spent. 0: never. */
  dodgeDistance: number;
  /** A speed gate gives it back too. A belly skim always does. */
  gateReset: boolean;
  /** Boosts for a belly skim that finds the charge still there. */
  skimBoosts: number;
  /** Seconds without harm at the start of a dodge. */
  dodgeSafeSeconds: number;
  /** A stall lasts so many seconds from the press, and only waits for the first `stallDelay` of them. */
  moveSeconds: number;
  stallDelay: number;
  /** The share of the side velocity that a stall leaves after each 1/120 s. */
  stallFade: number;
  /** What a rock costs, in rapidity, its shove, cu/s, and seconds without harm after it. */
  hitW: number;
  hitShove: number;
  invulnSeconds: number;
  /**
   * Passing a rock this close, cu from its surface, with the underside within `skimCone` degrees of facing it,
   * is a belly skim.
   */
  skimMargin: number;
  skimCone: number;
  /** Rapidity for flying through a speed gate. */
  gateW: number;
  /** How near the ship must come to pick them up, cu. */
  wispReach: number;
  orbReach: number;
  /** Past this far from the axis a current carries the ship back in, cu. */
  softWall: number;
}
