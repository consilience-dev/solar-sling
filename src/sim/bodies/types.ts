import type { Dir, Point } from '../flight/index';

/**
 * What a star, a planet or a black hole is, as plain data in true units, so that it can be written out, read back and
 * sent. It holds no picture and no rule of a game: how it looks is in `render/celestial`, and what it does to a ship
 * follows from its numbers (`effects.ts`).
 */

export type BodyKind =
  'star' | 'brownDwarf' | 'whiteDwarf' | 'neutronStar' | 'blackHole' | 'planet' | 'moon';

export interface Body {
  /** Its name within its system. */
  id: string;
  kind: BodyKind;
  /** The entry of the catalogue that it was made from. */
  type?: string;
  /** In Suns. */
  mass: number;
  /** km. Of a black hole, its horizon: `horizonOf(mass, spin)`. */
  radius: number;
  /** Of its surface, K. A body without one gives no light of its own. */
  kelvin?: number;
  spin?: Spin;
  /** Gas that glows round it on its way in. A black hole without any is dark. */
  disc?: GasDisc;
  /** Light and gas along the axis of its magnet, which a neutron star swings round with its spin. */
  beams?: Beams;
  /** How restless its surface is, 0 to 1: spots, arches of fire. */
  activity?: number;
  /** Of a planet or a moon, shares of its mass from 0 to 1: water in any form, and the light gas it kept from its birth. */
  water?: number;
  gas?: number;
  /** Which of the looks of its kind, where there are several: `giant`, `ocean`. */
  look?: string;
  /** Two bodies alike but for this look different. */
  seed?: number;
}

export interface Spin {
  /** Unit vector: seen from its tip the body turns against the clock. */
  axis: Dir;
  /** Once round, s of true time. */
  seconds?: number;
  /** For a black hole instead: how close it is to the fastest there can be, 0 to 1. */
  share?: number;
}

export interface GasDisc {
  /** km from the middle. It turns about the axis of the spin. */
  inner: number;
  outer: number;
  /** At its inner edge. */
  kelvin: number;
  /** Two thin beams of gas shoot out along the axis. */
  hasJets?: boolean;
}

export interface Beams {
  /** Between the magnet and the spin, rad. */
  tilt: number;
  /** Half the angle of a beam, rad. */
  half: number;
}

/** Two things that go round the point they balance on. Each may be a pair itself, so any system can be built. */
export interface Pair {
  pair: readonly [Node, Node];
  /** Half the length of the ellipse that one goes round the other, km. Of a circle, how far apart they are. */
  apart: number;
  /** 0, a circle, to below 1. */
  stretch?: number;
  /** Unit vector square to their orbit: seen from its tip they go against the clock. +y if not given. */
  normal?: Dir;
  /** The way from the first to the second where they are closest. It is set square to the normal. */
  toward?: Dir;
  /** Where they are at the start, as a share of a round since they were closest. */
  start?: number;
}

export type Node = Body | Pair;

/** How a system fits into a flight. All lengths and times of one system go by it, so its orbits and pulls stay true. */
export interface Scale {
  /** Kilometres to one cu. */
  km: number;
  /** Seconds of the system to one of the flight. 1 is true, above 1 is quicker. */
  pace: number;
}

export interface BodySystem {
  id: string;
  /** Goes up with any change to it. */
  version: number;
  scale: Scale;
  /** What balances at the middle of the system. */
  bodies: Node;
  /** Light of one Sun at 1,000 cu gives this share of a full charge a second. That a ship charges at all is invented. */
  charge?: number;
}

/** A thing that falls through a system: a rock or a wreck. Too light to pull on anything. */
export interface Falling extends Point {
  /** cu/s at t = 0. */
  velocity: Dir;
}
