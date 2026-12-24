import type { Body } from '../bodies/index';
import type { WorldGround } from '../ground/index';

/** A planet or a moon with the few numbers more that decide what it is like down there. */
export interface PlanetBody extends Body {
  /** Heat from its inside, 0 none to 1 as much as Jupiter's moon Io, for a moon that its planet kneads. */
  kneaded?: number;
  /** The pressure of its air where somebody measured it, bar. Without it the rules make a guess from the seed. */
  bar?: number;
}

/** What stands over a planet: the star, and how far away it is. */
export interface Sun {
  /** In Suns. */
  mass: number;
  light: number;
  kelvin: number;
  /** AU. */
  distance: number;
  /** Of the star and its planets, thousand million years. */
  age: number;
}

export type WorldKind =
  | 'bare'
  | 'desert'
  | 'temperate'
  | 'ocean'
  | 'icy'
  | 'cloudy'
  | 'lava'
  | 'smallGas'
  | 'giant'
  | 'hotGiant';

/** A layer of cloud in deep gas: what it is made of, and where its base lies. */
export interface Deck {
  of: 'ammonia' | 'sulfide' | 'water' | 'salt' | 'silicate';
  bar: number;
  kelvin: number;
  /** Under the level where the pressure is 1 bar, km. Above it is less than 0. */
  depth: number;
}

/** Air that has no ground under it. */
export interface DeepGas {
  /** Where the pressure is 1 bar. The body's radius is measured to there. */
  kelvin: number;
  /** K for each km down. */
  rise: number;
  /** From the top one down. */
  decks: readonly Deck[];
  /**
   * Here a ship comes to rest: km under 1 bar, bar and K. The gas is as dense there as the ship with its field, or `isHeld`:
   * the field bears no more, and holds the ship up in gas that is still thinner.
   */
  floats: { depth: number; bar: number; kelvin: number; isHeld: boolean };
}

export interface Air {
  bar: number;
  /** Most of it. */
  of: 'nitrogen' | 'carbonDioxide' | 'hydrogen' | 'steam';
  /** kg/m³ at the ground, and the height over which it thins to a third, m. */
  density: number;
  height: number;
}

/** What a planet is, worked out from its numbers alone. The same numbers give the same world in every engine. */
export interface World {
  kind: WorldKind;
  seed: number;
  /** m, and the pull at the surface, m/s². */
  radius: number;
  pull: number;
  /** K: what the star alone gives, and what it is at the ground, or at 1 bar where there is none. */
  warmth: number;
  kelvin: number;
  /** It turns one side to its star for good. */
  isLocked: boolean;
  /** How well it holds air against its star, with the Earth at 1. Under about 0.05 it loses all of it. */
  holds: number;
  air: Air | null;
  /** The share of the ground under water that is open, and under ice, 0 to 1. */
  sea: number;
  ice: number;
  hasLife: boolean;
  /** Without one, there is only gas. */
  ground: Omit<WorldGround, 'files'> | null;
  gas: DeepGas | null;
}
