/** The lessons for a beginner. Their words come with their maps, in one file, so the page fetches both at once. */

type LessonsFile = typeof import('../gen/momentum/lessons');
export type Lesson = import('../gen/momentum/lessons').Lesson;
export type LessonFlight = import('../gen/momentum/lessons').LessonFlight;
export type Hand = import('../gen/momentum/lessons').Hand;

export const fetchLessons = (): Promise<LessonsFile> => import('../gen/momentum/lessons');

/** The id of a lesson's map. A run code takes letters alone. */
export const lessonMap = (id: Lesson['id']): string =>
  `lesson${id[0]!.toUpperCase()}${id.slice(1)}`;
