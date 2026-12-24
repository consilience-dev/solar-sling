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
/** The canyon on Mars, on a page of its own. No number of the other pages leads to it. */
export const CANYON_AT = -3;
export const CANYON_FREE_AT = -4;
/** The Pair, after the canyon's two numbers. */
export const PAIR_AT = -5;
export const ROW = -1;
const USUAL_WEIGHT = 20;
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
  [CANYON_AT]: 'canyon',
  [CANYON_FREE_AT]: 'canyonFree',
  [PAIR_AT]: 'pair',
};

/** Which flight of the lessons has a number, or undefined for any other course. */
export const lessonAt = (number: number): (typeof LESSON_FLIGHTS)[number] | undefined =>
  LESSON_FLIGHTS[number - LESSONS_AT];

/**
 * From lesson to lesson, from there or from the star to the first of the numbered courses, and then on. Somebody who
 * comes from the lessons meets the star between the last course that cannot wreck a ship and the first that can.
 * Without `hasLessons` no number leads into a lesson. The canyon's race and its free flight lead to each other.
 */
export function nextCourse(number: number, isLearning = false, hasLessons = true): number {
  if (number === CANYON_AT) return CANYON_FREE_AT;
  if (number === CANYON_FREE_AT) return CANYON_AT;
  if (isLearning && number === BELTS_AT - 1) return LIGHTHOUSE_AT;
  if (isLearning && number === LIGHTHOUSE_AT) return BELTS_AT;
  const isLesson = hasLessons && lessonAt(number + 1) !== undefined;
  return number < FIRST_RINGS && !isLesson ? FIRST_RINGS : number + 1;
}

function placeOf(number: number): readonly [kind: string, seed: number] {
  const lesson = lessonAt(number);
  if (lesson) return [lessonMap(lesson.lesson.id), lesson.part];
  const apart = APART[number];
  return apart ? [apart, 1] : (ORDER[number - 1] ?? ['rings', number - FURTHER]);
}

/**
 * Which course has a number. `weight` is the pull of a map on the ground, cu/s². `density` scales the rocks and leaves rings, wisps and orbs alone. A recorded run keeps
 * this choice.
 */
export function chooseCourse(
  number: number,
  density: number,
  weight = USUAL_WEIGHT,
): ghosts.CourseChoice {
  const [kind, seed] = placeOf(number);
  const map = mapOf(kind)!;
  return {
    kind,
    id: String(seed),
    version: map.version,
    options: optionsOf(map, { density, weight }),
  };
}

export const LIGHTHOUSE = chooseCourse(LIGHTHOUSE_AT, 1);
export const PAIR = chooseCourse(PAIR_AT, 1);

/** What the page calls the course with a number, at the start of a line. */
export function courseTitle(number: number): string {
  const lesson = lessonAt(number);
  if (lesson) return `Lesson ${lesson.number}, ${lesson.lesson.name}`;
  return APART[number] ? mapOf(APART[number])!.name : `Course ${number}`;
}

/**
 * How fast that truly is in km a second, on a map where a cu is less than a km. On the larger ones the ship flies in a stream
 * near light speed, and this is null.
 */
export function paceOf(leg: Readonly<momentum.FlightLeg>, speed: number): number | null {
  const { id, ground } = leg as { id?: unknown; ground?: { lapse: number } };
  const map = typeof id === 'string' ? mapOf(id) : undefined;
  return map && map.kmPerCu < 1 ? (speed * map.kmPerCu) / (ground?.lapse ?? 1) : null;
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
