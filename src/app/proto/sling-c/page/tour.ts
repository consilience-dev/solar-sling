import type { Lesson } from '@/ui/guide';
import { arrivesIn, type Thing } from './arrivals';

/** What the tour can point at. */
export type Spot =
  | 'ship'
  | 'world'
  | 'gate'
  | 'number'
  | 'hull'
  | 'wall'
  | 'rocks'
  | 'drops'
  | 'fuelArc'
  | 'orb'
  | 'boostArc';

/** Names of the keys on the device last used. */
export interface KeyNames {
  hold: string;
  boost: string;
  steer: string;
  skip: string;
  /** Goes on from a stop. */
  next: string;
  /** Ticks "Flying start". */
  choose: string;
}

interface Stop {
  id: Spot;
  /** What brings it, or null for home. */
  with: Thing | null;
  text: string | ((k: KeyNames) => string);
}

/** Two to five words each. A system names only what is new in it. */
const STOPS: readonly Stop[] = [
  { id: 'ship', with: null, text: 'This is you.' },
  { id: 'world', with: null, text: 'Worlds. Hold to swing round one.' },
  { id: 'gate', with: null, text: 'The gate. Your way out.' },
  { id: 'number', with: null, text: 'Your speed. Reach light speed.' },
  { id: 'fuelArc', with: 'engine', text: (k) => `Fuel. Steer with ${k.steer}.` },
  { id: 'hull', with: 'hull', text: 'Your hull. Four hits break it.' },
  { id: 'wall', with: 'wall', text: 'The edge is a wall.' },
  { id: 'rocks', with: 'rocks', text: 'Rocks hurt too.' },
  { id: 'drops', with: 'drops', text: 'Blue drops are fuel.' },
  { id: 'orb', with: 'boost', text: 'Yellow orbs are boost.' },
  { id: 'boostArc', with: 'boost', text: (k) => `Your boost. ${k.boost} while you swing.` },
];

export const makeTour = (keys: () => KeyNames): Lesson[] =>
  STOPS.map(({ id, text }) => ({
    id,
    text: () => (typeof text === 'string' ? text : text(keys())),
    key: () => keys().next,
    until: { key: true },
  }));

/** The stops of a system, in order. */
export const stopsOf = (system: number, hasEngine: boolean): Spot[] =>
  STOPS.filter((s) => (s.with === null ? 0 : arrivesIn(s.with, hasEngine)) === system).map(
    (s) => s.id,
  );
