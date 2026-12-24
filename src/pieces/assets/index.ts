import { MAPS } from '../maps';
import { BODIES, SYSTEMS } from './bodies';
import { EARLIER_MAPS, EARLIER_PICTURES, EARLIER_THINGS } from './earlier';
import { CROSSING_PICTURES, FLIGHT_PICTURES, FLIGHT_THINGS } from './race';
import { SCREENS, SHARED_SCREENS, WORDS } from './screens';
import { SHARED } from './shared';
import { SOUNDS } from './sounds';
import type { Asset, Picture } from './types';
import { VOYAGE_PICTURES, VOYAGE_THINGS, WORLDS } from './voyage';

export { PLUMBING } from './shared';
export * from './types';

/** The maps of the race, from their own list. */
const RACE_MAPS: readonly Picture[] = MAPS.map(({ id, name, line, seeds }) => ({
  ...{ id: `map/${id}`, kind: 'map', name, about: line, places: ['race'] },
  files: ['pieces/maps.ts', 'gen/momentum/'],
  still: `map-${id}`,
  variety: seeds
    ? 'no: It is made by hand and always the same.'
    : 'yes: Every number makes another.',
}));

/** By the name of their folder in `sim/modes`. */
const MODES: readonly Picture[] = (
  [
    [
      'ring-race',
      'Ring race',
      'Rings against the clock, with hull, chains and medals.',
      'ui:race-start',
    ],
    [
      'star-run',
      'Star run',
      'Star systems and the crossings between them, on two clocks.',
      'ui:timeline-first',
    ],
    ['free-flight', 'Free flight', 'Any map without a goal.', 'ui:race-free'],
    ['lessons', 'Lessons', 'One move at a time, passed or missed.', 'map-lessonStop'],
  ] as const
).map(([id, name, about, still]) => ({
  ...{ id: `mode/${id}`, kind: 'mode', name, about, places: ['race'] },
  files: [`sim/modes/${id}/`],
  still,
  variety: 'no: Its rules are the same on every map.',
}));

const EARLIER_MODE: Picture = {
  ...{ id: 'mode/slingshot', kind: 'mode', name: 'Slingshot run', places: ['earlier'] },
  about: 'The first game: swing through systems in 2D and fly between them, to the Diner.',
  still: 'ui:map',
  files: ['sim/run/', 'sim/transit/', 'sim/cruise/'],
  variety: 'yes: A seed makes another galaxy.',
};
const VOYAGE_MODE: Picture = {
  ...{ id: 'mode/voyage', kind: 'mode', name: 'Long flight', places: ['voyage'] },
  about: 'From the ground of one world to the ground of another, without a cut.',
  still: 'voyage-proxima-low',
  files: ['sim/voyage/'],
  variety: 'no: Two star systems.',
};

/** Every asset of the game. */
export const ASSETS: readonly Asset[] = [
  ...FLIGHT_THINGS,
  ...BODIES,
  ...SYSTEMS,
  ...WORLDS,
  ...VOYAGE_THINGS,
  ...EARLIER_THINGS,
  ...FLIGHT_PICTURES,
  ...CROSSING_PICTURES,
  ...VOYAGE_PICTURES,
  ...EARLIER_PICTURES,
  ...SCREENS,
  ...SOUNDS,
  ...WORDS,
  ...RACE_MAPS,
  ...EARLIER_MAPS,
  ...MODES,
  VOYAGE_MODE,
  EARLIER_MODE,
  ...SHARED,
  ...SHARED_SCREENS,
];
