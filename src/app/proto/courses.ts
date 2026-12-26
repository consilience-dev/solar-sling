import {
  fetchedMap,
  fetchLessons,
  fetchMap,
  isOffered,
  lessonMap,
  mapOf,
  optionsOf,
} from '@/pieces';
import type { ghosts, momentum } from '@/sim';

/** Which map each course of the page is. A new map is an entry in `@/pieces`, and a place in `ORDER` if it has a number. */

const LIGHTHOUSE_KIND = 'lighthouse';

/** What the lessons say and ask for. The start card lists them, so they are here before the page opens. */
export const { HANDS, LESSONS_VERSION, makeLessons } = await fetchLessons();

/** Every flight of every lesson, in the order they are flown. */
export const LESSON_FLIGHTS = makeLessons().flatMap((lesson, at) =>
  lesson.flights.map((flight, part) => ({
    lesson,
    flight,
    /** Counted from 1, as the part of a lesson is. */
    number: at + 1,
    part: part + 1,
    isLast: part === lesson.flights.length - 1,
  })),
);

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

/** The first flight of the lessons, which end well before the other courses begin. */
export const LESSONS_AT = -20;
export const LIGHTHOUSE_AT = -2;
/** Not next to the Lighthouse: the numbers between are the canyon's, which is on its way. */
export const PAIR_AT = -5;
/** The test place for the true catch. Only its own page opens it. */
export const BOWL_AT = -6;
/** The same round a star that is fed harder. */
export const FURNACE_AT = -7;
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
  [PAIR_AT]: 'pair',
  [BOWL_AT]: 'bowl',
  [FURNACE_AT]: 'furnace',
};

/** Which flight of the lessons has a number, or undefined for any other course. */
export const lessonAt = (number: number): (typeof LESSON_FLIGHTS)[number] | undefined =>
  LESSON_FLIGHTS[number - LESSONS_AT];

/**
 * From lesson to lesson, from there or from the two systems to the first of the numbered courses, and then on. Somebody who
 * comes from the lessons meets the star between the last course that cannot wreck a ship and the first that can.
 * Without `hasLessons` no number leads into a lesson.
 */
export function nextCourse(number: number, isLearning = false, hasLessons = true): number {
  if (isLearning && number === BELTS_AT - 1) return LIGHTHOUSE_AT;
  if (isLearning && number === LIGHTHOUSE_AT) return BELTS_AT;
  if (number === LIGHTHOUSE_AT) return PAIR_AT;
  const isLesson = hasLessons && lessonAt(number + 1) !== undefined;
  return number < FIRST_RINGS && !isLesson ? FIRST_RINGS : number + 1;
}

/** The course before, or null at the first. Free flight and the row of pickups lead back to the race. */
export function courseBefore(number: number): number | null {
  if (number === LIGHTHOUSE_AT) return null;
  if (number === FIRST_RINGS) return PAIR_AT;
  if (number > FIRST_RINGS) return number - 1;
  return LIGHTHOUSE_AT;
}

/** The race's systems, in the order they are flown. */
export const SYSTEMS: readonly number[] = [LIGHTHOUSE_AT, PAIR_AT];

/** The other of the two systems, for the start card of each. The rings lead to the first. */
export const otherSystem = (number: number): number =>
  number === LIGHTHOUSE_AT ? PAIR_AT : LIGHTHOUSE_AT;

function placeOf(number: number): readonly [kind: string, seed: number] {
  const lesson = lessonAt(number);
  if (lesson) return [lessonMap(lesson.lesson.id), lesson.part];
  const apart = APART[number];
  return apart ? [apart, 1] : (ORDER[number - 1] ?? ['rings', number - FURTHER]);
}

/**
 * Which course has a number. `density` scales the rocks and leaves rings, wisps and orbs alone. A recorded run keeps
 * this choice.
 */
export function chooseCourse(number: number, density: number): ghosts.CourseChoice {
  const [kind, seed] = placeOf(number);
  const map = mapOf(kind)!;
  return { kind, id: String(seed), version: map.version, options: optionsOf(map, { density }) };
}

/** How the map of a course is flown well, where its entry in the list says so. */
export const tipOf = (number: number): string | undefined => mapOf(placeOf(number)[0])?.tip;

export const LIGHTHOUSE = chooseCourse(LIGHTHOUSE_AT, 1);
export const PAIR = chooseCourse(PAIR_AT, 1);

/** What the page calls the course with a number, at the start of a line. */
export function courseTitle(number: number): string {
  const lesson = lessonAt(number);
  if (lesson) return `Lesson ${lesson.number}, ${lesson.lesson.name}`;
  return APART[number] ? mapOf(APART[number])!.name : `Course ${number}`;
}

type Kind = Pick<ghosts.CourseChoice, 'kind'>;
/** Fetches what a course is built from, unless it is here already. Wait for it before the course is built. */
export const fetchCourse = async ({ kind }: Kind): Promise<void> => void (await fetchMap(kind));
export const isFetched = ({ kind }: Kind): boolean => fetchedMap(kind) !== undefined;

/** The same choice always builds the same course. */
export function buildCourse({ kind, id, options }: ghosts.CourseChoice): momentum.FlightLeg {
  const file = fetchedMap(kind);
  if (!file) throw new Error(`Not fetched: ${kind}`);
  return file.build(Number(id), options);
}

/** The course of a run that may come from anybody, or null if this page has no such course. */
export async function courseOf({
  course,
}: Readonly<ghosts.GhostRun>): Promise<momentum.FlightLeg | null> {
  const options = Object.fromEntries(course.options) as ghosts.CourseChoice['options'];
  const choice = { kind: course.kind, id: course.id, version: course.version, options };
  if (!isOffered(choice)) return null;
  await fetchCourse(choice);
  return buildCourse(choice);
}

export const courseFor = (number: number, density: number): momentum.FlightLeg =>
  buildCourse(chooseCourse(number, density));
