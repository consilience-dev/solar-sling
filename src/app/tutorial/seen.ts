import { HINT_IDS, type HintId } from '@/content';
import { type Assists, NO_ASSISTS, type SchoolLesson } from '@/ui/tutorial/model';
import { LESSON_IDS, type LessonId } from './guide';
import { TAG_WORDS, type TagWord } from './tags';

/** What the player has already been taught, and the help they asked for. */
export interface Seen {
  lessons: ReadonlySet<SchoolLesson>;
  hints: ReadonlySet<HintId>;
  assists: Assists;
  /** How often each word has stood beside a thing. */
  tags: Readonly<Partial<Record<TagWord, number>>>;
  /** What the guide has explained. */
  guide: ReadonlySet<LessonId>;
  /** A run was played to its end, so the whole display is shown from now on. */
  hasFinished: boolean;
}

/** Where it is kept. The persistence layer passes its own; without one it lasts until the page closes. */
export interface SeenBackend {
  read(): string | null;
  write(text: string): void;
}

export interface SeenStore {
  get(): Seen;
  update(change: Partial<Seen>): void;
}

const LESSONS: readonly SchoolLesson[] = ['swing', 'flight'];

export function createSeenStore(backend?: SeenBackend): SeenStore {
  let seen = parseSeen(quietly(() => backend?.read() ?? null));
  return {
    get: () => seen,
    update(change) {
      seen = { ...seen, ...change };
      const text = JSON.stringify({
        lessons: [...seen.lessons],
        hints: [...seen.hints],
        assists: seen.assists,
        tags: seen.tags,
        guide: [...seen.guide],
        hasFinished: seen.hasFinished,
      });
      quietly(() => backend?.write(text));
    },
  };
}

/** Storage can be blocked or full. The game goes on without it. */
function quietly<T>(use: () => T): T | null {
  try {
    return use();
  } catch {
    return null;
  }
}

/** Accepts anything, because the text comes from outside. Unknown entries are dropped. */
export function parseSeen(text: string | null): Seen {
  let data: Partial<Record<keyof Seen, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(text ?? '{}');
    if (parsed && typeof parsed === 'object') data = parsed;
  } catch {
    // Damaged data counts as none.
  }
  const known = <T extends string>(all: readonly T[], value: unknown): Set<T> =>
    new Set(Array.isArray(value) ? all.filter((id) => value.includes(id)) : []);
  const assists = { ...NO_ASSISTS };
  if (data.assists && typeof data.assists === 'object') {
    for (const key of Object.keys(assists) as (keyof Assists)[])
      assists[key] = (data.assists as Partial<Assists>)[key] === true;
  }
  const tags: Partial<Record<TagWord, number>> = {};
  if (data.tags && typeof data.tags === 'object') {
    for (const word of TAG_WORDS) {
      const n = (data.tags as Record<string, unknown>)[word];
      if (typeof n === 'number' && n > 0) tags[word] = Math.floor(n);
    }
  }
  return {
    lessons: known(LESSONS, data.lessons),
    hints: known(HINT_IDS, data.hints),
    assists,
    tags,
    guide: known(LESSON_IDS, data.guide),
    hasFinished: data.hasFinished === true,
  };
}
