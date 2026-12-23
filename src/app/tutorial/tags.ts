import type { Tag } from '@/ui/tutorial/model';

/** Every word that can stand beside a thing in the world. */
export const TAG_WORDS = [
  'BOOST',
  'REPAIR',
  'FUEL',
  'SCRAP',
  'SNACKS',
  'EXOTIC',
  'ROCK',
  'PLANET',
  'HOT',
  'DUST',
  'SLOW',
  'GATE',
  'HOLD',
  'LET GO',
] as const;
export type TagWord = (typeof TAG_WORDS)[number];

const TUNING = {
  /** A word is shown this many times, and then the player knows it. */
  times: 3,
  /** At most this many at once. */
  most: 3,
  /** Shown for less than this, it has not been read and does not count, seconds. */
  readSeconds: 0.8,
  /** Rest before the same word comes back on another thing, seconds. */
  restSeconds: 6,
  /** The middle of the picture. Outside it the display lies over the world. */
  /** Two words closer than this would lie on each other, as shares of the picture. */
  apart: { x: 0.13, y: 0.07 },
  view: { left: 0.05, right: 0.95, top: 0.2, bottom: 0.82 },
};

/** Something in the picture that could carry a word. */
export interface Candidate extends Tag {
  word: TagWord;
  /** Smaller is more interesting: usually the distance from the ship. */
  distance: number;
  /** These two tell the player when to act, so they come back at once and count however short they were. */
  isCue?: boolean;
}

const inView = ({ x, y }: Tag) => {
  const { left, right, top, bottom } = TUNING.view;
  return x > left && x < right && y > top && y < bottom;
};

/** Words stand above their thing. */
const isApart = (a: Tag, b: Tag) =>
  Math.abs(a.x - b.x) > TUNING.apart.x || Math.abs(a.y - a.r - (b.y - b.r)) > TUNING.apart.y;

/** How often each word has been shown. Kept with the rest of what the player has learned. */
export interface TagCounts {
  get(word: TagWord): number;
  add(word: TagWord): void;
}

/** Decides which things carry their name. The first three times only, one thing per word at a time. */
export class Tagger {
  private readonly shown = new Map<TagWord, { id: string; seconds: number; isCue: boolean }>();
  private readonly rest = new Map<TagWord, number>();

  constructor(private readonly counts: TagCounts) {}

  /** A new stage. What is on screen goes away and counts. */
  reset(): void {
    for (const word of [...this.shown.keys()]) this.end(word);
    this.rest.clear();
  }

  frame(seconds: number, candidates: readonly Candidate[]): Tag[] {
    for (const [word, left] of this.rest) {
      if (left <= seconds) this.rest.delete(word);
      else this.rest.set(word, left - seconds);
    }
    const tags: Tag[] = [];
    for (const [word, now] of [...this.shown]) {
      const same = candidates.find((c) => c.word === word && c.id === now.id && inView(c));
      if (!same) {
        this.end(word);
        continue;
      }
      // The one that came later gives way until there is room.
      if (!tags.every((t) => isApart(t, same))) continue;
      now.seconds += seconds;
      tags.push(same);
    }
    const fresh = candidates.filter((c) => inView(c)).sort((a, b) => a.distance - b.distance);
    for (const c of fresh) {
      if (tags.length >= TUNING.most) break;
      if (this.shown.has(c.word) || this.rest.has(c.word)) continue;
      if (this.counts.get(c.word) >= TUNING.times) continue;
      if (!tags.every((t) => isApart(t, c))) continue;
      this.shown.set(c.word, { id: c.id, seconds: 0, isCue: c.isCue ?? false });
      tags.push(c);
    }
    return tags.map(({ id, word, tone, x, y, r }) => ({ id, word, tone, x, y, r }));
  }

  private end(word: TagWord): void {
    const now = this.shown.get(word);
    this.shown.delete(word);
    if (!now) return;
    if (now.isCue || now.seconds >= TUNING.readSeconds) this.counts.add(word);
    if (!now.isCue && now.seconds >= TUNING.readSeconds) this.rest.set(word, TUNING.restSeconds);
  }
}
