import type { Lesson } from '@/ui/guide';

/** What the page can be asked to point at. */
export type Spot =
  | 'world'
  | 'number'
  | 'ladder'
  | 'star'
  | 'drops'
  | 'fuelArc'
  | 'orb'
  | 'boostArc'
  | 'gate'
  | 'hold';

/** Names of the keys on the device last used. */
export interface KeyNames {
  hold: string;
  boost: string;
  steer: string;
  skip: string;
  /** Goes on from a lesson that only tells. */
  next: string;
  /** Ticks "Flying start". */
  choose: string;
}

export type LessonId =
  'hold' | 'release' | 'ladder' | 'blocked' | 'fuel' | 'orb' | 'boost' | 'gate';

/** The plan's first seven lessons, in its words. Boost takes two stops: at the orb, and on the next line. */
export const makeLessons = (
  keys: () => KeyNames,
): (Lesson & { id: LessonId; pointAt: readonly Spot[] })[] => [
  {
    id: 'hold',
    text: 'Hold to grab it.',
    verb: 'Hold',
    key: () => keys().hold,
    until: { action: 'hold' },
    pointAt: ['world'],
  },
  {
    id: 'release',
    text: 'Your speed climbs while you hold. Let go when the arrow is green, before the ring runs out.',
    verb: 'Let go of',
    key: () => keys().hold,
    until: { action: 'release' },
    pointAt: ['hold'],
  },
  {
    id: 'ladder',
    text: 'This bar fills to the next step toward light speed.',
    key: () => keys().next,
    until: { key: true },
    pointAt: ['ladder'],
  },
  {
    id: 'blocked',
    text: 'You cannot fly straight through. Sling around.',
    key: () => keys().next,
    until: { key: true },
    pointAt: ['star'],
  },
  {
    id: 'fuel',
    text: () => `Blue drops are fuel, shown here. Fuel steers, with ${keys().steer}.`,
    key: () => keys().next,
    until: { key: true },
    pointAt: ['drops', 'fuelArc'],
    turnSeconds: 1.2,
  },
  {
    id: 'orb',
    text: 'Yellow orbs are boost, shown here.',
    key: () => keys().next,
    until: { key: true },
    turnSeconds: 1.2,
    pointAt: ['orb', 'boostArc'],
  },
  {
    id: 'boost',
    text: () => `Press ${keys().boost} while you hold a world. Boost speeds up the sling.`,
    key: () => keys().boost,
    until: { action: 'boost' },
    pointAt: ['boostArc'],
  },
  {
    id: 'gate',
    text: 'Leave through the gate. Faster out than in earns stars.',
    key: () => keys().next,
    until: { key: true },
    pointAt: ['gate'],
  },
];

/** What decides which lesson is due. */
export interface Moment {
  held: boolean;
  /** A world can be grabbed right now. */
  inReach: boolean;
  /** Green with the promise full, or the last moment before the snap. */
  ripe: boolean;
  /** Gold or later: the line has wound for a moment. */
  winding: boolean;
  /** Seconds in free flight since the last release that paid, or null before the first. */
  sinceSling: number | null;
  /** Seconds since the last lesson closed. */
  quiet: number;
  boostLeft: boolean;
  sees: Record<'star' | 'drops' | 'orb' | 'gate', boolean>;
}

const TUNING = {
  /** A sling is seen to its end before the next stop. */
  afterSling: 1.1,
  /** Least seconds of play between two stops. */
  quiet: 1.6,
};

/** The lesson this moment is right for, or null. Each comes when its thing first matters and is on the screen. */
export function lessonDue(m: Moment, given: ReadonlySet<LessonId>): LessonId | null {
  const need = (id: LessonId) => !given.has(id);
  // Whoever holds the key already has learned it.
  if (need('hold') && !m.held) return m.inReach ? 'hold' : null;
  if (need('release')) return m.held && m.ripe ? 'release' : null;
  if (m.held) {
    const due = need('boost') && !need('orb') && m.winding && m.boostLeft;
    return due && m.quiet > TUNING.quiet / 4 ? 'boost' : null;
  }
  if (m.sinceSling === null || m.sinceSling < TUNING.afterSling) return null;
  if (need('ladder')) return 'ladder';
  // A world in reach is for grabbing, not for reading.
  if (m.quiet < TUNING.quiet || m.inReach) return null;
  if (need('blocked') && m.sees.star) return 'blocked';
  if (need('fuel') && m.sees.drops) return 'fuel';
  if (need('orb') && m.sees.orb) return 'orb';
  if (need('gate') && m.sees.gate) return 'gate';
  return null;
}
