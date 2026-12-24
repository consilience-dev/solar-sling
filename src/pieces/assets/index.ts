import { MAPS } from '../maps';
import { BODIES, SYSTEMS } from './bodies';
import { EARLIER_MAPS, EARLIER_PICTURES, EARLIER_THINGS } from './earlier';
import { CROSSING_PICTURES, FLIGHT_PICTURES, FLIGHT_THINGS } from './race';
import { SCREENS, SHARED_SCREENS, WORDS } from './screens';
import { SHARED } from './shared';
import { SOUNDS } from './sounds';
import type { Asset, Course, Entry, Owner } from './types';
import { VOYAGE_PICTURES, VOYAGE_THINGS, WORLDS } from './voyage';

export { PLUMBING } from './shared';
export * from './types';

const MAP_FLIGHTS: Partial<Record<(typeof MAPS)[number]['id'], Course['flight']>> = {
  lighthouse:
    'yes: On the page since version 4, with a turn that a pilot can learn (flight notes 69.2).',
  pair: 'yes: The swing round the white star is the map. Its way in is still dull to the hands (flight notes 77.6).',
  mist: 'yes: The mist holds a new pilot where the rocks can still be steered round (flight notes 39.19).',
  straight: 'yes: Fast, and it wants only a little steering (flight notes 47).',
  glide: 'part: It reads as a surface to fly along, from pictures (flight notes 32.6).',
  flank: 'part: The planet reads as massive, from pictures (flight notes 35.1).',
  corner: 'part: The way through is accepted from the numbers of its builder (flight notes 23.1).',
};
/** The maps of the race, from their own list. */
const RACE_MAPS: readonly Course[] = MAPS.map(({ id, name, line, seeds }) => ({
  ...{ id: `map/${id}`, kind: 'map', name, about: line, places: ['race'] },
  files: ['pieces/maps.ts', 'gen/momentum/'],
  still: `map-${id}`,
  variety: seeds
    ? 'no: It is made by hand and always the same.'
    : 'yes: Every number makes another.',
  flight: MAP_FLIGHTS[id] ?? 'no: The flight lead has not judged this one.',
}));

/** By the name of their folder in `sim/modes`. */
const MODES: readonly Course[] = (
  [
    [
      'ring-race',
      'Ring race',
      'Rings against the clock, with hull, chains and medals.',
      'ui:race-start',
      'yes: Its courses are flown on the page, and picking one works (flight notes 56).',
    ],
    [
      'star-run',
      'Star run',
      'Star systems and the crossings between them, on two clocks.',
      'ui:timeline-first',
      'yes: Two systems and the crossing between them, as one race (flight notes 78.2).',
    ],
    [
      'free-flight',
      'Free flight',
      'Any map without a goal.',
      'ui:race-free',
      'no: The flight lead has not judged it.',
    ],
    [
      'lessons',
      'Lessons',
      'One move at a time, passed or missed.',
      'map-lessonStop',
      'part: The first lesson was flown twice. They rest until the race is done (flight notes 56).',
    ],
  ] as const
).map(([id, name, about, still, flight]) => ({
  ...{ id: `mode/${id}`, kind: 'mode', name, about, places: ['race'] },
  files: [`sim/modes/${id}/`],
  ...{ still, flight },
  variety: 'no: Its rules are the same on every map.',
}));

const EARLIER_MODE: Course = {
  ...{ id: 'mode/slingshot', kind: 'mode', name: 'Slingshot run', places: ['earlier'] },
  about: 'The first game: swing through systems in 2D and fly between them, to the Diner.',
  still: 'ui:map',
  files: ['sim/run/', 'sim/transit/', 'sim/cruise/'],
  variety: 'yes: A seed makes another galaxy.',
  flight: 'never: The flight lead judges the race. This game is kept aside.',
};
const VOYAGE_MODE: Course = {
  ...{ id: 'mode/voyage', kind: 'mode', name: 'Long flight', places: ['voyage'] },
  about: 'From the ground of one world to the ground of another, without a cut.',
  still: 'voyage-proxima-low',
  files: ['sim/voyage/'],
  variety: 'no: Two star systems.',
  flight: 'no: The flight lead has not flown it.',
};

const by = (owner: Owner, ...lists: readonly (readonly Entry[])[]): readonly Asset[] =>
  lists.flat().map((entry) => ({
    ...entry,
    owner: entry.owner ?? (entry.places.every((p) => p === 'earlier') ? 'builds' : owner),
  }));

/** Every asset of the game, and who looks after it. */
export const ASSETS: readonly Asset[] = [
  ...by('view', FLIGHT_THINGS),
  ...by('bodies', BODIES, SYSTEMS),
  ...by('worlds', WORLDS, VOYAGE_THINGS),
  ...by('builds', EARLIER_THINGS),
  ...by('view', FLIGHT_PICTURES),
  ...by('crossing', CROSSING_PICTURES),
  ...by('worlds', VOYAGE_PICTURES),
  ...by('builds', EARLIER_PICTURES),
  ...by('display', SCREENS),
  ...by('sound', SOUNDS),
  ...by('display', WORDS),
  ...by('courses', RACE_MAPS),
  ...by('builds', EARLIER_MAPS),
  ...by('mechanics', MODES),
  ...by('worlds', [VOYAGE_MODE]),
  ...by('builds', [EARLIER_MODE]),
  ...by('look', SHARED, SHARED_SCREENS),
];
