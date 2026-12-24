import { fetchLessons, type Lesson, lessonMap } from './lessons';
import type { MapHas, MapOptions, MapPiece } from './types';

const TUNING = {
  /** The scale of a place. A ship crosses it in seconds. */
  kmPerCu: 25,
  /** Close to the ground, where the ship has its true size. */
  closeKmPerCu: 0.005,
  /** cu/s², from the true pull of Mars to half of what the engine gives. */
  weight: { from: 0.742, to: 60 },
  /** As far as the page's slider goes. A pasted run asking for more rocks could keep the page busy for minutes. */
  density: { from: 0.5, to: 2 },
  /** Nine digits. */
  mostSeed: 999_999_999,
};

const { kmPerCu, closeKmPerCu, density, weight } = TUNING;
/** What only maps of the past had: a ship with a keel, and courses 2 and 3 as they were at first. */
const past = {
  hasKeel: { only: false, isOptional: true },
  hasHairpin: { only: true, isOptional: true },
} as const;

/** The flights of one lesson, by its seeds. */
const lesson = (
  id: Lesson['id'],
  name: string,
  line: string,
  has: readonly MapHas[],
  {
    flights = 1,
    bodies = [],
    version = 1,
  }: { flights?: 1 | 2; bodies?: readonly string[]; version?: number } = {},
): MapPiece => ({
  ...{ id: lessonMap(id), version, name, line, kmPerCu, has, bodies },
  seeds: flights === 1 ? [1] : [1, 2],
  options: {},
  async load() {
    const { makeLessons } = await fetchLessons();
    const own = makeLessons().find((one) => one.id === id)!.flights;
    return { build: (seed) => own[seed - 1]!.leg };
  },
});

/** Every map of the race. Its file is fetched when it is picked. */
export const MAPS: readonly MapPiece[] = [
  {
    id: 'lighthouse',
    version: 3,
    name: 'The Lighthouse',
    line: 'Gather the light of a white dwarf, then leave through the gate it opens.',
    kmPerCu,
    has: ['starlight', 'gate'],
    bodies: ['white-dwarf'],
    seeds: [1],
    options: {},
    async load() {
      const { makeLighthouse, lighthouseLines } = await import('../gen/momentum/lighthouse');
      return { build: () => makeLighthouse(), lines: lighthouseLines };
    },
  },
  {
    id: 'pair',
    version: 1,
    name: 'The Pair',
    line: 'Two white dwarfs, and gas that falls from one to the other. One corner or two.',
    kmPerCu,
    has: ['starlight', 'gate'],
    bodies: ['white-dwarf-pair'],
    seeds: [1],
    options: {},
    async load() {
      const { makePair, pairLines } = await import('../gen/momentum/pair');
      return { build: () => makePair(), lines: pairLines };
    },
  },
  {
    id: 'mist',
    version: 2,
    name: 'First rings',
    line: 'Rings in a mist that steadies the ship.',
    kmPerCu,
    has: ['rings'],
    bodies: [],
    options: { density, ...past },
    async load() {
      const { makeFirstMap } = await import('../gen/momentum/rings');
      return { build: (seed, options) => makeFirstMap(seed, Number(options.density)) };
    },
  },
  {
    id: 'straight',
    version: 1,
    name: 'The long bend',
    line: 'One long bend, to be flown with the engine always on.',
    kmPerCu,
    has: ['rings'],
    bodies: [],
    seeds: [1],
    options: { density, ...past },
    async load() {
      const { makeStraight } = await import('../gen/momentum/straight');
      return { build: (_, options) => makeStraight(Number(options.density)) };
    },
  },
  {
    id: 'ladder',
    version: 3,
    name: 'The climb',
    line: 'Rings in clear space, for the first flights without mist.',
    kmPerCu,
    has: ['rings'],
    bodies: [],
    seeds: [2, 3],
    options: { density, ...past },
    async load() {
      const { makeLadderMap } = await import('../gen/momentum/rings');
      return {
        build: (seed, options) =>
          makeLadderMap(seed === 2 ? 2 : 3, { density: Number(options.density) }),
      };
    },
  },
  {
    id: 'belts',
    version: 1,
    name: 'The belts',
    line: 'Three rings between belts of rock.',
    kmPerCu,
    has: ['rings'],
    bodies: [],
    options: { density, ...past },
    async load() {
      const { makeCourse } = await import('../gen/momentum/course');
      return { build: (seed, options) => makeCourse(seed, Number(options.density)) };
    },
  },
  {
    id: 'rings',
    version: 2,
    name: 'Rings',
    line: 'Six rings and a hairpin, different with every number.',
    kmPerCu,
    has: ['rings'],
    bodies: [],
    options: {
      density,
      isGentle: { only: false },
      ...past,
    },
    async load() {
      const { makeRingMap } = await import('../gen/momentum/rings');
      return {
        build: (seed, options) =>
          makeRingMap(seed, {
            density: Number(options.density),
            isGentle: false,
            hasHairpin: true,
          }),
      };
    },
  },
  {
    id: 'corner',
    version: 2,
    name: 'The Corner',
    line: 'A corner round a small star, with its stream to ride.',
    kmPerCu,
    has: ['rings'],
    bodies: ['red-dwarf'],
    options: { density, ...past },
    async load() {
      const { makeCorner } = await import('../gen/momentum/corner');
      return { build: () => makeCorner() };
    },
  },
  {
    id: 'glide',
    version: 1,
    name: 'The Glide',
    line: 'Hulls to land on belly first and glide along.',
    kmPerCu,
    has: ['rings', 'surfaces'],
    bodies: [],
    options: { density, ...past },
    async load() {
      const { makeGlideMap } = await import('../gen/momentum/glide');
      return { build: () => makeGlideMap() };
    },
  },
  {
    id: 'flank',
    version: 1,
    name: 'The Flank',
    line: 'Through the ring dust along the side of a giant planet.',
    kmPerCu,
    has: ['rings'],
    bodies: ['gas-giant'],
    options: { density, ...past },
    async load() {
      const { makeFlankMap } = await import('../gen/momentum/flank');
      return { build: () => makeFlankMap() };
    },
  },
  {
    id: 'open',
    version: 2,
    name: 'Free flight',
    line: 'Open space with something of everything, and no clock.',
    kmPerCu,
    has: ['surfaces'],
    bodies: [],
    seeds: [1],
    options: { density, ...past },
    async load() {
      const { makeOpenSpace } = await import('../gen/momentum/open-space');
      return { build: (_, options) => makeOpenSpace(Number(options.density)) };
    },
  },
  {
    id: 'row',
    version: 1,
    name: 'The row',
    line: 'A row of pickups to take from the side.',
    kmPerCu,
    has: [],
    bodies: [],
    seeds: [1],
    options: { density, ...past },
    async load() {
      const { makeRow } = await import('../gen/momentum/row');
      return { build: () => makeRow() };
    },
  },
  {
    id: 'canyon',
    version: 2,
    name: 'The Labyrinth of Night',
    line: 'Down into a canyon on Mars: walls to ride, a wreck, bridges and a tunnel.',
    kmPerCu: closeKmPerCu,
    has: ['rings', 'surfaces'],
    bodies: [],
    seeds: [1],
    options: { weight },
    async load() {
      const { canyonLines, makeCanyon } = await import('../gen/momentum/canyon');
      return {
        build: (_, { weight }) => makeCanyon({ weight: Number(weight) }),
        lines: canyonLines,
      };
    },
  },
  {
    id: 'canyonFree',
    version: 2,
    name: 'The Labyrinth of Night, free',
    line: 'The same canyon on Mars with no rings and no clock.',
    kmPerCu: closeKmPerCu,
    has: ['surfaces'],
    bodies: [],
    seeds: [1],
    options: { weight },
    async load() {
      const { makeCanyon } = await import('../gen/momentum/canyon');
      return {
        build: (_, { weight }) => makeCanyon({ isFree: true, weight: Number(weight) }),
      };
    },
  },
  // One move each, for somebody who has never flown.
  lesson('stop', 'Push and stop', 'Fly to a buoy and come to rest beside it.', []),
  lesson(
    'drift',
    'Against the drift',
    'A gate off to the side of the way that the ship drifts.',
    [],
  ),
  lesson('sling', 'The sling', 'A quarter turn round an anchor, and then half a turn.', [], {
    flights: 2,
  }),
  lesson('weave', 'Sling and let go', 'Three gates in a zigzag.', ['rings']),
  lesson('dodge', 'The dodge', 'A rock to step aside from, and a small one to break.', [], {
    flights: 2,
  }),
  lesson('stall', 'The stall', 'A gate behind a corner, met much too fast.', []),
  lesson('glide', 'The glide', 'One flat hull to land on belly first.', ['surfaces']),
  lesson('river', 'Out of the gas', 'A river of gas, and a gate outside it.', [], { version: 2 }),
  lesson(
    'light',
    'Light',
    'One loop of a white dwarf, until its light opens the gate.',
    ['starlight', 'gate'],
    { bodies: ['white-dwarf'], version: 2 },
  ),
];

const isSeed = (id: string): boolean => /^[1-9]\d*$/.test(id) && Number(id) <= TUNING.mostSeed;

/** What a run says of its map, which may come from anybody. */
export interface MapChoice {
  readonly kind: string;
  readonly id: string;
  readonly version: number;
  readonly options: Readonly<Record<string, unknown>>;
}

export const mapOf = (kind: string): MapPiece | undefined => MAPS.find(({ id }) => id === kind);

/** Whether today's game has that map and would build it so. One rule for every map. */
export function isOffered({ kind, id, version, options }: MapChoice): boolean {
  const map = mapOf(kind);
  if (!map || map.version !== version || !isSeed(id)) return false;
  if (map.seeds && !map.seeds.includes(Number(id))) return false;
  return Object.entries(map.options).every(([name, rule]) => {
    const value = Object.hasOwn(options, name) ? options[name] : undefined;
    if ('only' in rule) return value === rule.only || (value === undefined && !!rule.isOptional);
    return typeof value === 'number' && value >= rule.from && value <= rule.to;
  });
}

/** What a run writes down of its choice: the options that the map takes, with the values that are picked for them. */
export const optionsOf = ({ options }: MapPiece, picked: MapOptions): MapOptions =>
  Object.fromEntries(
    Object.entries(options)
      .filter(([, rule]) => !('isOptional' in rule))
      .map(([name, rule]) => [name, 'only' in rule ? rule.only : picked[name]!]),
  );
