import type { Picture, Place } from './types';

/** What lies over the picture, and every word in the game. */

const OLD: readonly Place[] = ['earlier'];
const UI = 'ui/screens';
const make =
  (kind: Picture['kind']) =>
  (
    id: string,
    name: string,
    about: string,
    files: readonly string[],
    still?: string,
    places: readonly Place[] = OLD,
  ): Picture => ({
    ...{ id: `${kind}/${id}`, kind, name, about, files, places },
    ...(still && { still: `ui:${still}` }),
    variety: 'no: There is one design.',
  });
const screen = make('screen');
const word = make('word');
const shared = make('shared');

export const SCREENS: readonly Picture[] = [
  screen(
    'race',
    'Display of a race',
    'Clock, rings or charge, fuel, speed, and what has just happened.',
    [
      'ui/race/index.tsx',
      'ui/race/race.css',
      'ui/race/notices.tsx',
      'ui/race/digits.tsx',
      'ui/race/model.ts',
    ],
    'race-flight',
    ['race'],
  ),
  screen(
    'race-result',
    'Result of a race',
    'Time, medal, rivals and a tip.',
    ['ui/race/result.tsx', 'ui/race/race.css'],
    'race-result',
    ['race'],
  ),
  screen(
    'crossing',
    'Display of a crossing',
    'Both clocks, the level, and the computer’s lines.',
    ['ui/race/crossing/'],
    'crossing-coast',
    ['crossing'],
  ),
  screen(
    'approach',
    'Chart of the approach',
    'Where the pilot picks a side of the star ahead.',
    ['ui/race/approach/'],
    'approach-own',
    ['crossing'],
  ),
  screen(
    'timeline',
    'Timeline of a run',
    'Every system and crossing, against the last run.',
    ['ui/race/timeline/'],
    'timeline-first',
    ['race'],
  ),
  screen(
    'race-page',
    'Page of the flight',
    'Start card, course picker, tuning, lessons and panels.',
    ['app/proto/proto.css'],
    undefined,
    ['race'],
  ),
  screen(
    'run-page',
    'Page of a run',
    'Start card, chart and rivals.',
    ['app/run/run.css'],
    undefined,
    ['race'],
  ),
  screen(
    'voyage-page',
    'Page of the long flight',
    'Heights, speeds, and where to go.',
    ['app/voyage/voyage.css'],
    undefined,
    ['voyage'],
  ),
  screen(
    'descent-page',
    'Page of the way down',
    'A test on a page of its own: height, speed, and who flies.',
    ['app/descent/descent.css'],
    undefined,
    ['voyage'],
  ),
  screen(
    'duel-page',
    'Page of the way down, to compare',
    'The way down in WebGL2 beside the one in WebGPU: pictures a second, late pieces, the longest wait.',
    ['app/descent/duel.css'],
    undefined,
    ['voyage'],
  ),
  screen(
    'crossing-page',
    'Page of a crossing',
    'The choices before a crossing.',
    ['app/crossing/crossing.css'],
    undefined,
    ['crossing'],
  ),
  screen(
    'show-pages',
    'Pages to look at one thing',
    'Bodies, planets, the yard near light speed, and the pass of a black hole.',
    ['app/bodies/bodies.css', 'app/worlds/worlds.css', 'app/light/light.css', 'app/pass/pass.css'],
    undefined,
    ['shelf'],
  ),
  screen(
    'title',
    'Title',
    'The sign of the game over a flying saucer.',
    [`${UI}/title/`, 'ui/components/logo.tsx'],
    'title',
  ),
  screen(
    'goal',
    'Goal and route',
    'Where the crew is going, and how far they are.',
    ['ui/journey/'],
    'goal',
  ),
  screen(
    'map',
    'Map of the Milky Way',
    'The way to the centre, with a painting for each system.',
    [`${UI}/map/`],
    'map-choice',
  ),
  screen(
    'arrival',
    'Arrival at a system',
    'The navigator’s chart, and the way in.',
    [`${UI}/arrival/`],
    'arrival',
  ),
  screen(
    'upgrade',
    'Shop',
    'Upgrades, supplies and the kiosk, each with a drawing.',
    [`${UI}/upgrade/`],
    'upgrade-kiosk',
  ),
  screen(
    'codex',
    'Codex',
    'A page with a picture for everything that has been met.',
    [`${UI}/codex/`],
    'codex',
  ),
  screen(
    'ending',
    'Endings',
    'A painting for each way that a run can end, and the score.',
    [`${UI}/ending/`],
    'ending',
  ),
  screen(
    'settings',
    'Settings',
    'Sound, picture and help for the hands.',
    [`${UI}/settings/`],
    'settings',
  ),
  screen(
    'controls',
    'Controls',
    'Keys and buttons, to look up and to change.',
    [`${UI}/controls/`, 'ui/bindings/'],
    'controls',
  ),
  screen('pause', 'Pause', 'Stop, carry on or give up.', [`${UI}/pause/`], 'pause'),
  screen(
    'hud',
    'Display of the slingshot game',
    'Speed, fuel, hull, snacks and medals.',
    ['ui/hud/', 'ui/cruise-moves.ts'],
    'hud-transit',
  ),
  screen(
    'lessons',
    'Lessons and hints',
    'Cards, the key strip, and the light on one thing at a time.',
    ['ui/tutorial/', 'ui/guide/', 'app/tutorial/glsl/'],
    'lesson-grab',
  ),
  screen(
    'toasts',
    'Short messages',
    'Lines of the crew and what has just happened.',
    ['ui/toasts/'],
    'hint-belt',
  ),
  screen('travel', 'Card of a journey', 'What the way between two systems costs.', [
    'app/travel-card.css',
  ]),
];

export const SHARED_SCREENS: readonly Picture[] = [
  shared(
    'ui-colours',
    'Colours, sizes and typefaces of the screens',
    'One list that every screen is styled from.',
    ['ui/tokens.css', 'ui/base.css', 'ui/fonts.ts'],
    undefined,
    ['race', 'crossing', 'earlier'],
  ),
  shared(
    'ui-parts',
    'Buttons, fields, icons and medals',
    'The parts that all screens are put together from.',
    ['ui/components/'],
  ),
  shared(
    'ui-paint',
    'Painted skies and objects behind the screens',
    'Brush strokes for the menus.',
    ['ui/paint/'],
  ),
];

export const WORDS: readonly Picture[] = [
  word(
    'crew',
    'What the crew says',
    'Pilot, navigator and the hungry one, in writing. They have no voices yet.',
    ['content/crew-lines.ts', 'content/pick-line.ts'],
  ),
  word('codex', 'Texts of the codex', 'Systems, regions and ideas.', [
    'content/codex.ts',
    'content/codex-concepts.ts',
    'content/codex-regions.ts',
    'content/codex-systems.ts',
  ]),
  word('names', 'Names of stars and planets', 'Made up for each run.', ['content/names.ts']),
  word('menus', 'Texts of the screens', 'Buttons, upgrades, endings and facts.', [
    'content/strings.ts',
    'content/reasons.ts',
  ]),
  word('lessons', 'Texts of the lessons', 'What the crew explains, and hints.', [
    'content/tutorial.ts',
  ]),
  word(
    'race',
    'Texts of a race',
    'Results, notices and the computer’s lines.',
    [
      'ui/race/text.ts',
      'ui/race/crossing/text.ts',
      'ui/race/timeline/text.ts',
      'app/proto/copy.ts',
    ],
    undefined,
    ['race', 'crossing'],
  ),
];
