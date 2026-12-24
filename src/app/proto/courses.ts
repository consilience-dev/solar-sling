import {
  LESSONS_VERSION,
  makeCorner,
  makeCourse,
  makeFirstMap,
  makeFlankMap,
  makeGlideMap,
  makeLadderMap,
  makeLessons,
  makeLighthouse,
  makeOpenSpace,
  makeRingMap,
  makeRow,
  makeStraight,
} from '@/gen/momentum';
import type { ghosts, momentum } from '@/sim';

/** Every course of the page. A new one is an entry in `KINDS`, and a place in `ORDER` if it has a number. */

type Options = ghosts.CourseChoice['options'];

interface Kind {
  /** Raise it when what it builds changes, so that a run flown before is known to be older. */
  version: number;
  /** What the page calls it. One without a name goes by its number. */
  name?: string;
  /** The seeds that it takes. Any, if left out. */
  seeds?: readonly number[];
  /** What a run has to have chosen beside the rocks. */
  options?: Options;
  /** It is one fixed place, which no slider changes. */
  isFixed?: boolean;
  build(seed: number, density: number): momentum.FlightLeg;
}

const LIGHTHOUSE_KIND = 'lighthouse';
const LESSON_KIND = 'lesson';

/** Every flight of every lesson, in the order they are flown. The first is seed 1. */
export const LESSON_FLIGHTS = makeLessons().flatMap((lesson, at) =>
  lesson.flights.map((flight, part) => ({
    lesson,
    flight,
    /** Counted from 1. */
    number: at + 1,
    isLast: part === lesson.flights.length - 1,
  })),
);

const KINDS: Readonly<Record<string, Kind>> = {
  open: {
    version: 2,
    name: 'Free flight',
    seeds: [1],
    build: (_, density) => makeOpenSpace(density),
  },
  /** Pickups to be met from the side, which is a move to learn and no race either. */
  row: { version: 1, name: 'The row', seeds: [1], build: () => makeRow() },
  /** An open system round a white dwarf. */
  [LIGHTHOUSE_KIND]: {
    ...{ version: makeLighthouse().version, name: 'The Lighthouse', seeds: [1], isFixed: true },
    build: () => makeLighthouse(),
  },
  /** One move each, for somebody who has never flown. */
  [LESSON_KIND]: {
    ...{ version: LESSONS_VERSION, name: 'Lesson', isFixed: true },
    seeds: LESSON_FLIGHTS.map((_, i) => i + 1),
    build: (seed) => LESSON_FLIGHTS[seed - 1]!.flight.leg,
  },
  /** A gentle ring map filled with mist. */
  mist: { version: 2, build: makeFirstMap },
  /** One long bend, to be flown with the engine always on. */
  straight: { version: 1, seeds: [1], build: (_, density) => makeStraight(density) },
  /** The gentle ring map without mist, and one with a climb. */
  ladder: {
    ...{ version: 3, seeds: [2, 3] },
    build: (seed, density) => makeLadderMap(seed === 2 ? 2 : 3, { density }),
  },
  /** Three rings between belts, the course that came first. */
  belts: { version: 1, build: makeCourse },
  /** Ring maps without end, each with a hairpin. */
  rings: {
    ...{ version: 2, options: { isGentle: false } },
    build: (seed, density) => makeRingMap(seed, { density, isGentle: false, hasHairpin: true }),
  },
  /** Round a star, hulls to glide on, and the side of a giant planet. */
  corner: { version: 2, build: () => makeCorner() },
  glide: { version: 1, build: () => makeGlideMap() },
  flank: { version: 1, build: () => makeFlankMap() },
};

/** The numbered courses, from 1. After them come ring maps without end, the seed two less than the number. */
const ORDER: ReadonlyArray<readonly [kind: string, seed: number]> = [
  ['mist', 1],
  ['straight', 1],
  ['ladder', 2],
  ['ladder', 3],
  ['belts', 1],
  ['rings', 4],
  ['rings', 5],
  ['corner', 1],
  ['glide', 1],
  ['flank', 1],
  // The turn of 143 degrees that the second course of the ladder had at first.
  ['rings', 2],
];
const FURTHER = 2;

const numberOf = (kind: string, seed = 1): number =>
  1 + ORDER.findIndex(([k, s]) => k === kind && s === seed);

/** The first flight of the lessons. The others follow it. */
export const LESSONS_AT = -20;
export const LIGHTHOUSE_AT = -2;
export const ROW = -1;
export const FREE_FLIGHT = 0;
export const FIRST_RINGS = 1;
/** The first courses where nothing slows the ship and the way bends. */
export const LADDER: readonly number[] = [numberOf('ladder', 2), numberOf('ladder', 3)];
export const BELTS_AT = numberOf('belts');
export const CORNER_AT = numberOf('corner');
export const GLIDE_AT = numberOf('glide');
export const FLANK_AT = numberOf('flank');
export const HAIRPIN_AT = numberOf('rings', 2);

const APART: Readonly<Record<number, string>> = {
  [FREE_FLIGHT]: 'open',
  [ROW]: 'row',
  [LIGHTHOUSE_AT]: LIGHTHOUSE_KIND,
};

/** Which flight of the lessons has a number, or undefined for any other course. */
export const lessonAt = (number: number): (typeof LESSON_FLIGHTS)[number] | undefined =>
  LESSON_FLIGHTS[number - LESSONS_AT];

/** From lesson to lesson, from there or from the star to the first of the numbered courses, and then on. */
export const nextCourse = (number: number): number =>
  number < FIRST_RINGS && !lessonAt(number + 1) ? FIRST_RINGS : number + 1;

/** As far as the page's slider goes. A pasted run asking for more rocks could keep the page busy for minutes. */
const DENSITY = { min: 0.5, max: 2 };

/**
 * Which course has a number. `density` scales the rocks and leaves rings, wisps and orbs alone. A recorded run keeps
 * this choice.
 */
export function chooseCourse(number: number, density: number): ghosts.CourseChoice {
  const apart = APART[number];
  const [kind, seed] = lessonAt(number)
    ? [LESSON_KIND, number - LESSONS_AT + 1]
    : apart
      ? [apart, 1]
      : (ORDER[number - 1] ?? ['rings', number - FURTHER]);
  const { version, options, isFixed } = KINDS[kind]!;
  return { kind, id: String(seed), version, options: isFixed ? {} : { density, ...options } };
}

export const LIGHTHOUSE = chooseCourse(LIGHTHOUSE_AT, 1);

/** What the page calls the course with a number, at the start of a line. */
export const courseTitle = (number: number): string =>
  KINDS[chooseCourse(number, 1).kind]!.name ?? `Course ${number}`;

/** The same choice always builds the same course. */
export function buildCourse({ kind, id, options }: ghosts.CourseChoice): momentum.FlightLeg {
  const course = KINDS[kind];
  if (!course) throw new Error(`No such course: ${kind}`);
  return course.build(Number(id), Number(options.density));
}

/** The course of a run that may come from anybody, or null if this page has no such course. */
export function courseOf({ course }: Readonly<ghosts.GhostRun>): momentum.FlightLeg | null {
  const { kind, id, version } = course;
  const known = Object.hasOwn(KINDS, kind) ? KINDS[kind]! : null;
  if (known?.version !== version || !/^[1-9]\d{0,8}$/.test(id)) return null;
  if (known.seeds && !known.seeds.includes(Number(id))) return null;
  const options = Object.fromEntries(course.options) as Options;
  const { density } = options;
  if (!known.isFixed) {
    if (typeof density !== 'number' || !(density >= DENSITY.min && density <= DENSITY.max))
      return null;
    // The courses of a ship that had a keel, and what courses 2 and 3 were called before.
    if (options.hasKeel || options.hasHairpin === false) return null;
    if (Object.entries(known.options ?? {}).some(([name, value]) => options[name] !== value))
      return null;
  }
  return buildCourse({ kind, id, version, options });
}

export const courseFor = (number: number, density: number): momentum.FlightLeg =>
  buildCourse(chooseCourse(number, density));
