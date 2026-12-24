import type { bodies, ghosts, momentum } from '@/sim';

/** What a list shows of a piece and what picking it needs. It holds no content, so a list costs next to nothing. */
export interface Card {
  /** Never changed and never given to anything else: saved runs hold it. */
  readonly id: string;
  /** Goes up when a run flown before would no longer fly the same. A new look does not raise it. */
  readonly version: number;
  readonly name: string;
  /** One line about it. */
  readonly line: string;
}

/**
 * What a map has that a mode may need. `rings`: discs to fly through. `starlight`: a star to charge at. `gate`: a way
 * out that is shut at first. `surfaces`: hulls to glide on.
 */
export type MapHas = 'rings' | 'starlight' | 'gate' | 'surfaces';

/** What an option of a map may be. An option that a map does not name changes nothing in it. */
export type OptionRule =
  | { readonly from: number; readonly to: number }
  | { readonly only: boolean; readonly isOptional?: true };

export type MapOptions = ghosts.CourseChoice['options'];

/** What comes with a map's file. */
export interface MapFile {
  /** The same seed and options always build the same map, as plain data. */
  build(seed: number, options: MapOptions): momentum.FlightLeg;
  /** The ways that the game's own ghosts fly it, where the map has its own. */
  lines?(): Readonly<Record<'cadet' | 'pilot' | 'ace' | 'legend', momentum.Line>>;
  /** The ways that they fly it in a race of systems, where the light they leave with counts too. Without them: `lines`. */
  raceLines?(): Readonly<Record<'cadet' | 'pilot' | 'ace' | 'legend', momentum.Line>>;
}

/** A body or a system of bodies in the shared list, so that no map can name one that is not there. */
export type BodyName = bodies.CatalogueId | keyof typeof bodies.SYSTEMS;

export interface MapPiece extends Card {
  /** How far one unit of it is, km. */
  readonly kmPerCu: number;
  readonly has: readonly MapHas[];
  /** The stars and planets that are in it whatever its seed. */
  readonly bodies: readonly BodyName[];
  /** The seeds it knows. None named: any whole number from 1. */
  readonly seeds?: readonly number[];
  readonly options: Readonly<Record<string, OptionRule>>;
  readonly load: () => Promise<MapFile>;
}
