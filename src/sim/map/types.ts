import type { Dir, Point, Ship, ShipTuning } from '../flight/index';

/**
 * What is where, as plain data that can be written out and read back, and what it does to any ship. Nothing here
 * knows what a flight is for.
 */

export interface Rock {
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

/** A heavy thing: it pulls every ship, falling with the square of distance. What is there to hit is a rock. */
export interface Pull extends Point {
  /** The pull out to `near`, cu/s². From `fade` to `reach` it goes to nothing. */
  pull: number;
  near: number;
  fade: number;
  reach: number;
}

/**
 * A piece of hull that ships cannot pass from either side, with a live face. A field over that face holds a ship that
 * shows it its underside, and pushes it on along its own way as long as it flies along the plate.
 */
export interface Plate extends Point {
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
  plates?: Plate[];
}

/** A ship on a map, and what it has done to it. Several ships can fly one map, since the map itself never changes. */
export interface Visitor extends Ship {
  leg: WorldMap;
  tuning: ShipTuning & MapTuning;
  /** Seconds since the start. A rock is at its start + velocity * t. */
  t: number;
  /** The underside faces a rock within twice `skimMargin` that has not been passed yet. */
  bellyNear: boolean;
  /** The plate that a ship glides along, or -1, and for how many seconds it has. */
  gliding: number;
  glideTime: number;
  /** How thick the mist is that the ship is in, 0 (none) to 1. */
  mist: number;
  /** Seconds without harm that are left after a hit. */
  invuln: number;
  /** 1 once collected, flown through or hit. The index is the one in the leg. */
  wispTaken: Uint8Array;
  orbTaken: Uint8Array;
  gateTaken: Uint8Array;
  rockHit: Uint8Array;
  /** 1 once a glide along the plate has paid. */
  plateSkimmed: Uint8Array;
  /** Close passes that gave nothing back because the underside was turned away. */
  wisps: number;
  orbs: number;
  /** 1 once a rock has been passed close by, so that it counts only once. */
  skimmed: Uint8Array;
}

/**
 * What the world did. `surface`: the ship ran into a rock or a plate. `glide`: it has glided along a plate for long
 * enough to count, once a plate. `pass`: it passed one close by, `isBelly` with its
 * underside turned to it. `target`: it flew through one for the first time. `mistIn`, `mistOut`: it entered or
 * left the mist.
 */
export type MapEvent = Point &
  (
    | { type: 'wisp' | 'orb'; index: number }
    | { type: 'target'; index: number }
    | ({ type: 'surface' } & ({ index: number } | { plate: number }))
    | { type: 'glide'; plate: number }
    | { type: 'pass'; index: number; isBelly: boolean }
    | { type: 'mistIn' | 'mistOut' }
  );

export interface MapTuning {
  /** The share of its thrust that the engine gives for nothing on an empty tank, so that no flight is a dead end. */
  wispFuel: number;
  /** The shove of a rock, cu/s, and for how many seconds after it no rock does anything. */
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
  /** How near the ship must come to pick them up, cu. */
  wispReach: number;
  orbReach: number;
  /** For a course without bounds: how far from the axis, and beyond either end, the current begins, cu. */
  softWall: number;
  endWall: number;
}
