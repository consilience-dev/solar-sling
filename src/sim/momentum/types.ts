/**
 * What the parts of the momentum flight prototype share. Axes as in today's sim: x right, y up, z forward
 * along the course, in cu. Directions are unit vectors, never angles or quaternions, because the picture
 * mirrors z.
 *
 * There are two speeds. The stream carries the ship, the rings and the rocks together at the cruise rapidity
 * `w`, which only events change. The velocity of the ship is how it moves among them: a plain vector with no
 * drag and no direction that is special. There is one clock, the player's.
 */

export type Dir = [x: number, y: number, z: number];

/** A ship that is towed to the gate has `arrived` too, see `towed`. */
export type FlightOutcome = 'arrived' | 'wrecked';

export interface FlightState {
  /** Seconds since the start. A rock is at its start + velocity * t. */
  t: number;
  /** The same, for the page. */
  seconds: number;
  x: number;
  y: number;
  z: number;
  /** Velocity, cu/s. It stays as it is until the ship pushes, dodges, stalls, is hit or meets an edge. */
  vx: number;
  vy: number;
  vz: number;
  /** Cruise rapidity of the stream, now, at the start, and the most so far. Rings raise it, hits lower it. */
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
  /** The brake is pushing against its velocity. */
  braking: boolean;
  /** The one charge that a dodge or a stall spends: 1 is ready, and less is how much of it has come back. */
  dodgeReady: number;
  /** Seconds left of a stall, 0 when there is none. The hang itself begins `stallDelay` after the press. */
  stall: number;
  /** The underside faces a rock within twice `skimMargin` that has not been passed yet. */
  bellyNear: boolean;
  /** The plate that a ship glides along, or -1, and for how many seconds it has. */
  gliding: number;
  glideTime: number;
  /** How thick the mist is that the ship is in, 0 (none) to 1. */
  mist: number;
  hull: number;
  /** Seconds without harm that are left after a hit. */
  invuln: number;
  /** 1 once collected, flown through or hit. The index is the one in the leg. */
  wispTaken: Uint8Array;
  orbTaken: Uint8Array;
  gateTaken: Uint8Array;
  rockHit: Uint8Array;
  /** 1 once a glide along the plate has paid. */
  plateSkimmed: Uint8Array;
  /** Counts for the results. */
  hits: number;
  dodges: number;
  stalls: number;
  /** Speed that dodges and stalls have taken away, cu/s. */
  driftRemoved: number;
  /** How often the charge came back: from a rock passed belly first, from a speed gate, by distance flown. */
  flipResets: number;
  gateResets: number;
  distanceResets: number;
  /** Rocks passed close by, belly first. */
  skims: number;
  /** Close passes that gave nothing back because the underside was turned away. */
  nearMisses: number;
  gates: number;
  wisps: number;
  orbs: number;
  boosts: number;
  fuelBurned: number;
  /** The tank ran empty, and the engine only has its reserve until there is a little fuel again. */
  isDry: boolean;
  /** Seconds flown so. */
  emptySeconds: number;
  /** Rings taken one soon after another: how many in the chain that lives now, how long it still lives, s. */
  chain: number;
  chainLeft: number;
  longestChain: number;
  /** Seconds until the stream closes and the ship is towed to the gate. */
  secondsLeft: number;
  /** It was towed. That costs one hull pip, but never the last, and every star. */
  towed: boolean;
  /** Null while flying. */
  outcome: FlightOutcome | null;
}

export interface FlightRock {
  /** Where it is at t = 0, but for its swing. It drifts in a straight line from there. `rockAt` follows it. */
  x: number;
  y: number;
  z: number;
  radius: number;
  vx: number;
  vy: number;
  vz: number;
  /** A path that repeats, on top of the drift: a * sin(turn) + b * cos(turn), one turn in so many seconds. */
  swing?: FlightSwing;
  /**
   * For a star: it never gives way, and whatever touches it leaves straight out at this speed at least, cu/s.
   * Any other rock shoves with `hitShove`, and lets the ship pass from then on.
   */
  shove?: number;
}

export interface FlightSwing {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  seconds: number;
}

/** The space of a course, from and to on each axis. */
export interface FlightBounds {
  x: [from: number, to: number];
  y: [from: number, to: number];
  z: [from: number, to: number];
}

/** A fuel wisp, or a boost orb worth one charge. */
export interface FlightPickup {
  x: number;
  y: number;
  z: number;
}

/**
 * A piece of hull that ships cannot pass from either side, with a live face. A field over that face holds a ship that
 * shows it its underside, and pushes it on along its own way as long as it flies along the plate.
 */
export interface FlightPlate extends FlightPickup {
  /** The place is the middle of the live face. Unit vectors: out of that face there, and the way it is long. */
  normal: Dir;
  along: Dir;
  /** Along `along`, measured on the face, and across it, cu. */
  length: number;
  width: number;
  /** Radius of a curve along `along`. Above 0 the live face is its outside, below 0 its hollow. None: flat. */
  bend?: number;
  field: {
    /** How far out it reaches, and the height that it holds a ship at, cu. */
    reach: number;
    height: number;
    /** The most it pulls toward the plate. Below the engine's thrust, so that a ship can always leave. */
    hold: number;
    /** It pushes a ship off that comes lower than `height`, so hard at the face itself, cu/s². */
    push: number;
    /** How hard it pushes a ship on, cu/s². */
    along: number;
  };
}

/** A ring, taken once by flying through it from either side. */
export interface FlightGate {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Unit vector square to its disc. Without one it faces along z. */
  normal?: Dir;
  /** Off the course and worth its rapidity, but not needed for the star of the rings. */
  isBonus?: boolean;
}

/**
 * Gas that pulls every ship toward rest and feeds it fuel, so that in it a ship goes where it points and stops
 * when let go. It is plain data and knows nothing of the ship. Without a `tube` or a `disc` it fills the whole course.
 */
export interface FlightMist {
  /** The pull is `drag` times the speed, 1/s, but never more than `pull`, cu/s². */
  drag: number;
  pull: number;
  /** Fuel it gives, per second. */
  fuel: number;
  /** It thins out over so many cu, inside the skin of a tube and outside that of a hole. */
  edge: number;
  /** Round a line of points, out to a radius, with round ends. */
  tube?: { line: FlightPickup[]; radius: number };
  /** Balls without any mist, for a ring that stands in the open. */
  holes?: (FlightPickup & { radius: number })[];
  /** A flat ring round a point instead of a tube. The gas in it goes round, and may creep in or out. */
  disc?: FlightDisc;
  /**
   * How fast the gas of a tube moves along its line, first point to last: one speed for each point, cu/s, eased
   * in between. The ship is pulled toward moving with the gas. Without a flow it is at rest.
   */
  flow?: number[];
}

/** It reaches from `inner` to `outer`, and `half` to either side of its plane. */
export interface FlightDisc extends FlightPickup {
  /** Unit vector square to its plane. */
  normal: Dir;
  inner: number;
  outer: number;
  half: number;
  /**
   * From near to far: at a distance from the middle, how fast the gas goes round, by the right hand about the
   * normal, and how fast it creeps inward, cu/s. Even in between, and outside them the nearest one holds.
   */
  rounds: { at: number; round: number; inward: number }[];
}

/** A heavy thing: it pulls every ship, falling with the square of distance. What is there to hit is a rock. */
export interface FlightPull extends FlightPickup {
  /** The pull out to `near`, cu/s². From `fade` to `reach` it goes to nothing. */
  pull: number;
  near: number;
  fade: number;
  reach: number;
}

export interface FlightLeg {
  seed: number;
  length: number;
  rocks: FlightRock[];
  wisps: FlightPickup[];
  orbs: FlightPickup[];
  /** In the order of the course. They may be taken in any order. */
  gates: FlightGate[];
  destination: FlightGate & { name: string };
  /** Seconds to beat for a star. Ring chains take their time from it, so a course without one has none. */
  par?: number;
  /** Outside it a current carries the ship back in. Without it `softWall` and `endWall` say where. */
  bounds?: FlightBounds;
  /** Where several overlap it is as thick as the thickest, and the rest is their average by thickness. */
  mist?: FlightMist[];
  pulls?: FlightPull[];
  plates?: FlightPlate[];
}

export interface FlightEvent {
  /**
   * `miss`: the clock ran out and the ship is towed. `empty`: the last of the fuel has just burned. `dodgeEmpty`: a press of the dodge without a charge.
   * `dodgeReady`: the charge came back by distance flown. `flipReset`: a gate or a rock gave it back.
   * `skim`: a rock was passed close by, belly first. `skimBoost`: that gave a boost, as the charge was there.
   * `chainGrow`: a second ring or a later one of a chain, `chainBreak`: such a chain ran out of time.
   * `nearMiss`: a rock was passed close by with the underside turned away.
   * `mistIn`, `mistOut`: the ship entered or left the mist.
   */
  type:
    | 'hit'
    | 'wisp'
    | 'orb'
    | 'gate'
    | 'chainGrow'
    | 'chainBreak'
    | 'boost'
    | 'dodge'
    | 'stall'
    | 'dodgeEmpty'
    | 'dodgeReady'
    | 'flipReset'
    | 'skim'
    | 'skimBoost'
    | 'nearMiss'
    | 'mistIn'
    | 'mistOut'
    | 'empty'
    | 'arrive'
    | 'miss'
    | 'wreck';
  /** Which rock, wisp, orb or gate. */
  index?: number;
  /** For a hit or a skim: which plate, when it was no rock. */
  plate?: number;
  /** Where it happened. For a boost or a dodge: its direction. */
  x?: number;
  y?: number;
  z?: number;
  /** For a dodge: the speed against it that it took away, cu/s. */
  removed?: number;
  /** For a gate or a skim: the rapidity it gave. */
  gain?: number;
  /** For the events of a chain: its rings. */
  chain?: number;
  /** For a flip reset: what gave the charge back. */
  cause?: 'gate' | 'skim';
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
   * The held direction in the axes of the course as the player sees it with either camera, each -1 to 1.
   * The gravity drive follows it, and so does a dodge in the `screen` frame.
   */
  dirX: number;
  dirY: number;
  dirZ?: number;
  /**
   * How far the trigger is squeezed, 0 to 1: that share of the thrust, for that share of the fuel. A key or a
   * button is `true`, which is all of it.
   */
  thrust: boolean | number;
  /**
   * Held: pushes against the velocity, wherever the nose points, until the ship is at rest. Burns fuel, and
   * thrust does nothing meanwhile.
   */
  brake?: boolean;
  /** Pressed: spends a charge on a shove along the push direction, or ahead when nothing is held. */
  boost: boolean;
  /** Pressed: spends the charge on a dodge the held way, or on a stall with no way held. */
  dodge: boolean;
}

/** Every number that shapes the feel. The sim reads them on every tick, so a slider may change them in flight. */
export interface FlightTuning {
  /** Speed along z that the ship enters with, cu/s. */
  entrySpeed: number;
  /** Push along the nose, the same in every direction, cu/s². */
  thrust: number;
  /** Push of the brake, cu/s², and its fuel per second. To turn and burn is meant to be quicker and cheaper. */
  brake: number;
  brakeFuel: number;
  /** While the nose engine thrusts it also pushes against the slide across the nose, up to `slipForce`, cu/s², for fuel. */
  slipAssist: boolean;
  slipForce: number;
  /** At this speed thrust, boost and dodge can still turn the ship but no longer speed it up, cu/s. */
  topSpeed: number;
  /** Nothing makes the ship faster than this, the course included, cu/s. */
  ceiling: number;
  /** Fuel per second of full push. */
  fuelBurn: number;
  /** The share of its thrust that the engine gives for nothing on an empty tank, so that no flight is a dead end. */
  reserveThrust: number;
  startFuel: number;
  maxFuel: number;
  wispFuel: number;
  startCharges: number;
  maxCharges: number;
  /** Speed that a boost adds along the nose at once, cu/s. */
  boostKick: number;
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
  /** 0 to 1: how firmly a coasting ship stops drifting across its nose. 0 is true momentum. */
  stabiliser: number;
  dodgeFrame: DodgeFrame;
  /** Speed that a dodge adds, and the most it first takes away of what opposes it, cu/s. */
  dodgeKick: number;
  dodgeCut: number;
  /** A stick held less far than this, 0 to 1, has no direction: the press is a stall. */
  dodgeMinStick: number;
  /** The charge comes back after so many cu of path from where it was spent. 0: never. */
  dodgeDistance: number;
  /** A speed gate gives it back too. A belly skim always does. */
  gateReset: boolean;
  /** Rapidity for a belly skim, once per rock. */
  skimW: number;
  /** Boosts for a belly skim that finds the charge still there. */
  skimBoosts: number;
  /** Seconds without harm at the start of a dodge. */
  dodgeSafeSeconds: number;
  /** A stall lasts so many seconds from the press, and only waits for the first `stallDelay` of them. */
  moveSeconds: number;
  stallDelay: number;
  /** The most speed that a stall takes away, cu/s. `Infinity` stops the ship from any speed. */
  stallCut: number;
  /** The share of it, and of every push meanwhile, that is left after each 1/120 s of the hang. */
  stallFade: number;
  /** The stall keeps the speed along the nose, and its cut goes only to the slide across it. */
  stallKeepsNose: boolean;
  /** What a rock costs, in rapidity, its shove, cu/s, and seconds without harm after it. */
  hitW: number;
  hitShove: number;
  invulnSeconds: number;
  /**
   * Passing a rock this close, cu from its surface, with the underside within `skimCone` degrees of facing it,
   * is a belly skim. Creeping past it slower than `skimSpeed`, cu/s, is not.
   */
  skimMargin: number;
  skimCone: number;
  skimSpeed: number;
  /**
   * The field of a plate holds a ship whose underside faces it within `glideCone` degrees. It pushes the ship on in
   * full up to `glidePath` degrees between its way and the plate, and not at all from `glidePathEnd`. It damps a
   * ship that leaves, per second. A glide of `glideSeconds` counts as a skim, once a plate.
   */
  glideCone: number;
  glidePath: number;
  glidePathEnd: number;
  glideDamp: number;
  glideSeconds: number;
  /** Rapidity for flying through a ring, without chains. */
  gateW: number;
  /** Rings taken soon after each other form a chain: the first is worth `chainW`, each later one a step more. */
  ringChain: boolean;
  chainW: number;
  chainStep: number;
  /** A chain lives this share of par ÷ (rings + 1) after each ring. */
  chainShare: number;
  /** How near the ship must come to pick them up, cu. */
  wispReach: number;
  orbReach: number;
  /** For a course without bounds: how far from the axis, and beyond either end, the current begins, cu. */
  softWall: number;
  endWall: number;
  /** Seconds from the start until the stream closes. */
  clock: number;
}
