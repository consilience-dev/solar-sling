/**
 * The ship and what a pilot does with it. It knows nothing of what is around it, of goals or of scores: whatever
 * holds it reaches it through the doors in `doors.ts`. Axes are x right, y up, z forward, in cu. Directions are
 * unit vectors, never angles or quaternions, because the picture mirrors z.
 */

export type Dir = [x: number, y: number, z: number];

/** A place. */
export interface Point {
  x: number;
  y: number;
  z: number;
}

/** A ship on its way. */
export interface Ship {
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
  /** The jets at the nose push back along it: which share of their greatest push, 0 to 1. */
  reverse: number;
  /** The brake is pushing against its velocity. */
  braking: boolean;
  /** The one charge that a dodge or a stall spends: 1 is ready, and less is how much of it has come back. */
  dodgeReady: number;
  /** The surface that the ship glides on, or -1, and for how many seconds it has. */
  gliding: number;
  glideTime: number;
  /** How far the field under the belly is pressed in, 0 to 1. */
  fieldPress: number;
  /** The push of the keel in this step, cu/s², and how far it is open: 0 is folded. */
  keel: Dir;
  keelOpen: number;
  /** The same for the fin at the tail, which steadies the nose. It goes in with the keel, but stays out in a swing. */
  finOpen: number;
  /** The pilot holds the keel folded. */
  drifting: boolean;
  /** The sling while it is out, and else null. */
  sling: Sling | null;
  /** Seconds left of a stall, 0 when there is none. The hang itself begins `stallDelay` after the press. */
  stall: number;
  /** Counts for the results. */
  dodges: number;
  /** Landings on the field: absorbed, and thrown back unharmed. */
  glides: number;
  bounces: number;
  stalls: number;
  /** Speed that dodges and stalls have taken away, cu/s. */
  driftRemoved: number;
  /** Speed that the keel has scrubbed, cu/s, and seconds for which the pilot held it folded. */
  scrubbed: number;
  driftSeconds: number;
  /** How often the charge came back: from a rock passed belly first, from a speed gate, by distance flown. */
  distanceResets: number;
  /** Throws of the sling, and the seconds and the fuel that they took. */
  slings: number;
  slingSeconds: number;
  slingFuel: number;
  /** Close passes that gave nothing back because the underside was turned away. */
  boosts: number;
  fuelBurned: number;
  /** The tank ran empty, and the engine only has its reserve until there is a little fuel again. */
  isDry: boolean;
  /** Seconds flown so. */
  emptySeconds: number;
  tuning: ShipTuning;
  /** Turn rates, rad/s, in the senses of the input. */
  pitchRate: number;
  yawRate: number;
  rollRate: number;
  dodgeWasDown: boolean;
  /** Seconds left in which the keel brings the way back to the nose after a dodge, and not the nose to the way. */
  leadWait: number;
  /** The way through the gas at the last turn of the nose, or all zero. */
  travel: Dir;
  /** Seconds left for which a dodge keeps the keel folded. */
  keelWait: number;
  /** Seconds left in which small rocks burst on the ship. */
  dodgeSafe: number;
  boostWasDown: boolean;
  /** What became of the landing that is going on, on which surface, and how fast the ship came in, cu/s. */
  landing: 'none' | 'glide' | 'bounce' | 'through';
  landed: number;
  landedAt: number;
  /** The velocity that a stall leaves the ship with, set as its hang begins. */
  hangV: Dir;
  /** How the gas round the ship moves, cu/s, as the world says. A stall works against it. At rest it is all zero. */
  gas: Dir;
  /** Where the ship is bound for, if a game says so: the sling is thrown to that side when the nose leans to none. */
  goal: Readonly<Point> | null;
  slingWasDown: boolean;
  /** Seconds until the sling can be thrown again. */
  slingWait: number;
}

/** A thrown sling: where its anchor is, how long the line is by now, cu, and how hard it pulls in this step, cu/s². */
export interface Sling extends Point {
  length: number;
  pull: number;
  /** How the gas moves that the anchor holds on to, cu/s, as the world says. */
  gas: Dir;
  /** What the pull of the line has given to the gas that the anchor holds, on top of that, cu/s. */
  slip: Dir;
  /** How long it was thrown, cu, where that goes by the speed. Without it that is `slingReach`. */
  thrown?: number;
}

/** What the ship itself does. `dodgeReady`: the charge came back by distance flown. `empty`: the fuel is gone.
 * `sling`: its anchor holds, at that place. `slingEnd`: it is in again. `slingNo`: a press that threw nothing, as the
 * last one is only just in, the ship is too slow, the tank is empty and the ship too fast for what is left, or a star is in the
 * way of the line.
 * `glide`: it has glided for `glideSeconds`. `bounce`: its field threw it back. */
export type ShipEvent =
  | { type: 'boost'; x: number; y: number; z: number }
  | { type: 'dodge'; x: number; y: number; z: number; removed: number }
  | { type: 'stall'; x: number; y: number; z: number }
  | { type: 'glide' | 'bounce'; surface: number; x: number; y: number; z: number }
  | { type: 'sling'; x: number; y: number; z: number }
  | { type: 'slingEnd'; cause: 'release' | 'dry' | 'parted' | 'hit' | 'dodge' }
  | { type: 'slingNo'; why: 'wait' | 'slow' | 'dry' | 'star' | 'thin' }
  | { type: 'dodgeEmpty' }
  | { type: 'dodgeReady' }
  | { type: 'empty' };

/** Takes what happens, at once. */
export type Tell<Event> = (event: Event) => void;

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
export interface ShipInput {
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
  /** The same for the jets at the nose, which push back along it. The drive has them push against its ahead. */
  reverse?: boolean | number;
  /**
   * Held: pushes against the velocity, wherever the nose points, until the ship is at rest. Burns fuel, and
   * thrust does nothing meanwhile.
   */
  brake?: boolean;
  /** Held: folds the keel, so that the ship keeps its velocity wherever the nose points. */
  drift?: boolean;
  /** Pressed and held: throws the anchor of the sling out to the side, and swings round it until it is let go. */
  sling?: boolean;
  /** Pressed: spends a charge on a shove along the push direction, or ahead when nothing is held. */
  boost: boolean;
  /** Pressed: spends the charge on a dodge the held way, or on a stall with no way held. */
  dodge: boolean;
}

export interface ShipTuning {
  /** From its middle to anything it touches, cu. */
  radius: number;
  /** Speed along z that the ship enters with, cu/s. */
  entrySpeed: number;
  /** Push along the nose, the same in every direction, cu/s². */
  thrust: number;
  /** Push of the jets at the nose, cu/s², and their fuel per second. On an empty tank the reserve is their limit. */
  reverse: number;
  reverseFuel: number;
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
  /**
   * The share of its thrust that the engine gives for nothing on an empty tank, so that no flight is a dead end. It
   * adds no speed above `entrySpeed`.
   */
  reserveThrust: number;
  startFuel: number;
  maxFuel: number;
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
  /**
   * The keel, a blade of the ship's field along its nose: it takes away what the ship has of speed through the gas
   * across the nose, `keelGrip` of it per second, but never more than `keelBite`, cu/s². It adds no speed and burns no
   * fuel. A bite of 0 is a ship without one.
   */
  keelBite: number;
  keelGrip: number;
  /** A dodge folds it for so many seconds. Once it may open again it takes `keelOpens` seconds. */
  keelDodge: number;
  keelOpens: number;
  /** Each cu/s of speed that it scrubs brings the charge back like so many cu flown. */
  scrubCharge: number;
  /**
   * With the keel out it steadies the nose as feathers steady an arrow: a full stick holds the nose so many degrees ahead
   * of the way through the gas, and a stick let go brings it back onto it. 0 leaves the turning alone.
   */
  leadMost: number;
  /** How quickly the nose gets there, 1/s, how gently it comes back with the stick let go, and how fast it swings round to a way far off it at most, rad/s. */
  leadSettle: number;
  leadReturn: number;
  leadSwing: number;
  /** After a dodge has let the keel out again, a nose that the pilot leaves alone stays where it is for so long, s. */
  leadDodge: number;
  /** Up to `leadSlow`, cu/s through the gas, the ship turns freely, and from `leadFast` on the hold is whole. */
  leadSlow: number;
  leadFast: number;
  dodgeFrame: DodgeFrame;
  /**
   * Speed that a dodge adds, cu/s, and the share more that it adds at the top speed: a fast ship meets more gas to
   * push off from. That share only turns the ship and never makes it faster. Before that it takes away what opposes it, up to `dodgeCut`, cu/s.
   */
  dodgeKick: number;
  dodgeKickGrowth: number;
  dodgeCut: number;
  /** A stick held less far than this, 0 to 1, has no direction: the press is a stall. */
  dodgeMinStick: number;
  /** The charge comes back after so many cu of path from where it was spent. 0: never. */
  dodgeDistance: number;
  /**
   * The field under the belly meets a surface so many cu from the middle of the ship, when the belly faces it within
   * `fieldCone` degrees. It pushes away evenly harder up to `fieldForce`, cu/s², at the surface.
   */
  fieldReach: number;
  fieldCone: number;
  fieldForce: number;
  /** Pressed in by more than four fifths it stiffens, up to so much where the hull touches, cu/s². */
  fieldMost: number;
  /**
   * A ship that comes in slower than `fieldSoft`, cu/s, glides. Up to `fieldHard` it bounces off, with `fieldBounce`
   * of that speed. Faster than that it goes through the field.
   */
  fieldSoft: number;
  fieldHard: number;
  fieldBounce: number;
  /** The share of its speed that a glide costs, per second, and how long one lasts before it counts, s. */
  glideDrag: number;
  glideSeconds: number;
  /**
   * The sling: its anchor is thrown so many cu to the side, by a ship that is at least `slingLeast` fast in its gas. The
   * nose has to lean more than `slingLean` degrees off the way to choose the side. A `slingPull` of 0 is a ship without
   * one. The line is the same field as under the belly, so it pulls no harder than `fieldMost`, cu/s².
   */
  slingReach: number;
  slingLeast: number;
  slingLean: number;
  slingPull: number;
  /** It parts at so many times its length. It burns one fuel a second for so much pull. Without fuel it holds this. */
  slingParts: number;
  slingBurn: number;
  slingDry: number;
  /**
   * Whether a line that has paid out draws back in, and which share of the speed it took it then gives back, 0 to 1. At
   * 0 it stays as long as it is and gives back nothing.
   */
  slingReturn: number;
  /**
   * How much gas the anchor holds, in masses of the ship. It takes up the momentum of the turn, so that a turn costs
   * 4 sin²(half of it) / `slingGrip` of the energy. At 0 it is as if the anchor stood in rock, and a turn costs nothing.
   */
  slingGrip: number;
  /**
   * Whether a fast ship throws a longer line, just so long that its pull holds the speed on the circle. The race does not
   * have it, and it is not among its settings, for the sake of the flights that were recorded there.
   */
  slingLong?: boolean;
  /**
   * With it a long line is cut for the speed through the gas in which its knot lands, and is thrown square to the way
   * through that. So a knot in gas that comes against the ship flings it.
   */
  slingFling?: boolean;
  /** A nose that leans to no side throws the line over the roof, and not toward the goal. For a place without one. */
  slingRoof?: boolean;
  /** Seconds from its end to the next throw. */
  slingWait: number;
  /** For so many seconds after the press the field lies round the hull, and small rocks burst on it. */
  dodgeSafeSeconds: number;
  /** It reaches so far beyond the hull then, cu. The picture draws it as large. */
  dodgeShell: number;
  /** A stall lasts so many seconds from the press, and only waits for the first `stallDelay` of them. */
  moveSeconds: number;
  stallDelay: number;
  /** The most speed through the gas that a stall takes away, cu/s. `Infinity` stops the ship from any speed. */
  stallCut: number;
  /** The share of it, and of every push meanwhile, that is left after each 1/120 s of the hang. */
  stallFade: number;
  /** The stall keeps the speed along the nose, and its cut goes only to the slide across it. */
  stallKeepsNose: boolean;
}
