import type { Dir, Point, Ship, ShipTuning } from '../flight/index';
import type { Hold } from './hold';
import type { Moves } from './orbit';
import type { Scar } from './scars';

/**
 * What is where, as plain data that can be written out and read back, and what it does to any ship. Nothing here
 * knows what a flight is for.
 */

export interface Rock extends Moves {
  /** Where it is at t = 0, but for its swing. It drifts in a straight line from there. `rockAt` follows it. */
  x: number;
  y: number;
  z: number;
  radius: number;
  vx: number;
  vy: number;
  vz: number;
  /** A path that repeats, on top of the drift: a * sin(turn) + b * cos(turn), one turn in so many seconds. */
  swing?: Swing;
  /**
   * For a star: it never gives way, and whatever touches it leaves straight out at this speed at least, cu/s.
   * Any other rock shoves with `hitShove`, and lets the ship pass from then on.
   */
  shove?: number;
  /**
   * It is a part of another rock, the one with this index in `rocks`: a drawn-out star is made of several balls. Whatever
   * a ship does to a part it does to the whole, and only the whole has a picture and a name.
   */
  of?: number;
}

export interface Swing {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  seconds: number;
}

/** The space of a course, from and to on each axis. */
export interface Bounds {
  x: [from: number, to: number];
  y: [from: number, to: number];
  z: [from: number, to: number];
}

/** A disc to fly through, from either side. */
export interface Target {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Unit vector square to its disc. Without one it faces along z. */
  normal?: Dir;
  /** A star to charge at. It is not flown through: it is taken once the ship has gathered this much of its light. */
  light?: Light;
  /** Of a gate that opens to a charged ship: how much charge it asks for. The unit is the ship's, and 1 is what it asks by default. */
  asks?: number;
}

/** The light of a star, which falls with the square of distance. Any rock in between shades it. */
export interface Light {
  /** So far from its middle, cu, a ship gathers so much charge a second. */
  at: number;
  rate: number;
}

/**
 * Gas that pulls every ship toward rest and feeds it fuel, so that in it a ship goes where it points and stops
 * when let go. It is plain data and knows nothing of the ship. Without a `tube` or a `disc` it fills the whole course.
 */
export interface Mist {
  /** The pull is `drag` times the speed, 1/s, but never more than `pull`, cu/s². */
  drag: number;
  pull: number;
  /** Fuel it gives, per second. */
  fuel: number;
  /** It thins out over so many cu, inside the skin of a tube and outside that of a hole. */
  edge: number;
  /** Round a line of points, out to a radius, with round ends. */
  tube?: { line: Point[]; radius: number };
  /** Balls without any mist, for a ring that stands in the open. */
  holes?: (Point & { radius: number })[];
  /** A flat ring round a point instead of a tube. The gas in it goes round, and may creep in or out. */
  disc?: Disc;
  /**
   * How fast the gas of a tube moves along its line, first point to last: one speed for each point, cu/s, eased
   * in between. The ship is pulled toward moving with the gas. Without a flow it is at rest.
   */
  flow?: number[];
  /** What it is made of, for the picture and the words: the dust of a planet's ring. No rule goes by it. */
  look?: 'dust';
}

/** It reaches from `inner` to `outer`, and `half` to either side of its plane. */
export interface Disc extends Point {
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

/** A star that shines on a map without being its goal, or one that moves. */
export interface Lamp extends Point, Moves {
  light: Light;
  /** The rock that is the star itself, which throws no shadow of its own light. */
  rock?: number;
}

/** A heavy thing: it pulls every ship, falling with the square of distance. What is there to hit is a rock. */
export interface Pull extends Point, Moves {
  /** The pull out to `near`, cu/s². From `fade` to `reach` it goes to nothing. */
  pull: number;
  near: number;
  fade: number;
  reach: number;
  /** Radius of the horizon of a black hole, cu. Near one the pull grows faster than with the square. */
  horizon?: number;
  /**
   * How a spinning hole carries space round with it: along its axis, cu³/s. It turns the way of a ship and never changes
   * its speed. Whoever passes with the spin is held off, and against it drawn in.
   */
  whirl?: Dir;
}

/**
 * A piece of hull, large enough to land on. Ships cannot pass it from either side, for the whole flight, and can glide
 * on both.
 */
export interface Surface extends Point {
  /** The place is the middle of its face. Unit vectors: out of the face there, and the way it is long. */
  normal: Dir;
  along: Dir;
  /** Along `along`, measured on the face, and across it, cu. */
  length: number;
  width: number;
  /** Radius of a curve along `along`. Above 0 the face is its outside, below 0 its hollow. None: flat. */
  bend?: number;
}

/**
 * The whirlpool of a star that is fed and has a strong field. The field keeps the gas off at `rim`, and inside it is a clear
 * bowl. The point is the middle of the star. Its magnet has its axis on the normal.
 */
export interface Whirlpool extends Point {
  /** Unit vector square to its plane. The gas goes round by the right hand about it. */
  normal: Dir;
  /** Of the star, cu, its mass as a pull at a distance of 1 cu, cu³/s², and its field over the poles, T. */
  radius: number;
  mass: number;
  tesla: number;
  /** From the axis to the rim, and to where the whirlpool ends, cu. */
  rim: number;
  outer: number;
  /** It is thinner than it is far from the star by this factor. */
  slim: number;
  /** The density in its middle, and that of the haze halfway across the bowl, kg/m³. */
  middle: number;
  haze: number;
  /** The star turns once in so long, s, and the haze with it, by the right hand about the normal. */
  spin: number;
  /**
   * Where the gas comes down: a bright ring round each pole, at this magnetic latitude, rad. Both together give off so many
   * times the star's own light. Half of it comes from a thin column so high over the face, cu. `fedStar` works them out.
   */
  caps: { latitude: number; light: number; column: number };
}

export interface WorldMap {
  length: number;
  rocks: Rock[];
  wisps: Point[];
  orbs: Point[];
  /** In the order of the course. They may be taken in any order. */
  gates: Target[];
  destination: Target;
  /** Outside it a current carries the ship back in. Without it `softWall` and `endWall` say where. */
  bounds?: Bounds;
  /** Where several overlap it is as thick as the thickest, and the rest is their average by thickness. */
  mist?: Mist[];
  pulls?: Pull[];
  whirlpool?: Whirlpool;
  /** With them the ship charges in the light of them all. Without them, in that of the star among `gates`. */
  lamps?: Lamp[];
  surfaces?: Surface[];
}

/** A ship on a map, and what it has done to it. Several ships can fly one map, since the map itself never changes. */
export interface Visitor extends Ship {
  leg: WorldMap;
  tuning: ShipTuning & MapTuning;
  /** Seconds since the start. A rock is at its start + velocity * t. */
  t: number;
  /** The underside faces a rock within twice `skimMargin` that has not been passed yet. */
  bellyNear: boolean;
  /** How thick the mist is that the ship is in, 0 (none) to 1. */
  mist: number;
  /** The light it has gathered, in one unit at every star, and what comes in now, 1/s. A gate states what it asks for. */
  charge: number;
  light: number;
  /** Seconds until the collector is out again after a hit. No light comes in before that. */
  folded: number;
  /** Seconds without harm that are left after a hit. */
  invuln: number;
  /** 1 once collected, flown through, hit or broken. The index is the one in the leg. */
  wispTaken: Uint8Array;
  orbTaken: Uint8Array;
  gateTaken: Uint8Array;
  rockHit: Uint8Array;
  /** 1 once the ship has glided on it. */
  glided: Uint8Array;
  /** Close passes that gave nothing back because the underside was turned away. */
  wisps: number;
  orbs: number;
  /** 1 once a rock has been passed close by, so that it counts only once. */
  skimmed: Uint8Array;
  /** Its hold on a star, while it has one. Whether the button of the sling was down, and has had its throw. */
  hold: Hold | null;
  holdWasDown: boolean;
  holdSpent: boolean;
  /** The button is down a little before the star is in reach, and takes it there. */
  holdWaits: boolean;
  /** A stick that led the ship in a bowl's hold does not turn it at once when that ends: until then, s. */
  stickEases?: number;
  /** It is in gas that stops a fast ship. */
  isMired?: boolean;
  /** Where it ran into things, the latest last. No rule of the flight reads them. */
  scars: readonly Scar[];
}

/**
 * What the world did. `crash`: the ship ran into a rock or a surface, straight at it at `speed`, cu/s. `mire`: it came into gas that stops a fast ship. `break`: a rock burst on its field. `pass`: it passed one close by, `isBelly` with its
 * underside turned to it. `target`: it flew through one for the first time, or has gathered all of its light. `mistIn`, `mistOut`: it entered or
 * left the mist.
 */
export type MapEvent = Point &
  (
    | { type: 'wisp' | 'orb'; index: number }
    | { type: 'crash'; index: number; speed: number }
    | { type: 'break'; index: number }
    | { type: 'crash'; surface: number; speed: number }
    // The thick middle of a whirlpool, at that speed through it.
    | { type: 'mire'; speed: number }
    | { type: 'target'; index: number }
    | { type: 'pass'; index: number; isBelly: boolean }
    | { type: 'mistIn' | 'mistOut' }
  );

export interface MapTuning {
  /** The share of its thrust that the engine gives for nothing on an empty tank, so that no flight is a dead end. */
  wispFuel: number;
  /** The shove of a rock, cu/s, and for how many seconds after it no rock does anything. */
  hitShove: number;
  invulnSeconds: number;
  /** A rock of this radius or less, cu, bursts on the field of a ship that has just dodged, and gives so much fuel. */
  breakRadius: number;
  breakFuel: number;
  /**
   * Passing a rock this close, cu from its surface, with the underside within `skimCone` degrees of facing it,
   * is a belly skim. Creeping past it slower than `skimSpeed`, cu/s, is not.
   */
  skimMargin: number;
  skimCone: number;
  skimSpeed: number;
  /** How near the ship must come to pick them up, cu. */
  wispReach: number;
  orbReach: number;
  /** For a course without bounds: how far from the axis, and beyond either end, the current begins, cu. */
  softWall: number;
  endWall: number;
  /**
   * The magnetic field over the poles of a star that has a whirlpool, T. With one the sling takes hold of the star
   * itself from beside it. The race does not have it, and it is not among its settings, so that every flight that was
   * recorded in the race can still be flown again.
   */
  starField?: number;
  /**
   * The charge that such a hold takes each second for 1,000 cu/s² in one tesla and thick gas, where the line hangs as
   * deep as it can. With less room it is more, by the square of that.
   */
  starPrice?: number;
  /** And the most current that the line carries then, million amperes. */
  starAmps?: number;
  /**
   * Whether a ship that the line cannot hold so low slides out no farther than to the lowest circle that the line can
   * carry at its speed. Without it the circle is left where the swing of the slide ends.
   */
  starSlide?: boolean;
}
