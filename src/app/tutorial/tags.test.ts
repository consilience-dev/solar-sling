import { describe, expect, it } from 'vitest';
import { type Candidate, Tagger, type TagWord } from './tags';

const thing = (word: TagWord, id: string, x = 0.5, y = 0.5, distance = 10): Candidate => ({
  id,
  word,
  tone: 'good',
  x,
  y,
  r: 0.02,
  distance,
});

function setUp() {
  const counts: Partial<Record<TagWord, number>> = {};
  const tagger = new Tagger({
    get: (word) => counts[word] ?? 0,
    add: (word) => {
      counts[word] = (counts[word] ?? 0) + 1;
    },
  });
  const words = (seconds: number, ...things: Candidate[]) =>
    tagger.frame(seconds, things).map((t) => t.word);
  return { counts, tagger, words };
}

describe('words beside things', () => {
  it('name the nearest of a kind, three times in all', () => {
    const { tagger, words, counts } = setUp();
    const near = thing('FUEL', 'near', 0.3, 0.5, 5);
    const far = thing('FUEL', 'far', 0.7, 0.5, 50);
    expect(tagger.frame(0, [far, near]).map((t) => t.id)).toEqual(['near']);
    for (let i = 0; i < 3; i++) {
      expect(words(1, thing('FUEL', `${i}`))).toEqual(i === 0 ? ['FUEL'] : ['FUEL']);
      words(1, thing('FUEL', `${i}`));
      words(10);
      words(10);
    }
    expect(counts.FUEL).toBe(3);
    expect(words(1, thing('FUEL', 'again'))).toEqual([]);
  });

  it('do not count when nobody could read them', () => {
    const { words, counts } = setUp();
    words(0, thing('ROCK', 'a'));
    words(0.2, thing('ROCK', 'a'));
    words(0.1);
    expect(counts.ROCK).toBeUndefined();
  });

  it('never lie on each other', () => {
    const { words } = setUp();
    const fuel = thing('FUEL', 'f', 0.5, 0.5, 1);
    const close = thing('SCRAP', 's', 0.55, 0.51, 2);
    expect(words(0, fuel, close)).toEqual(['FUEL']);
    expect(words(0.1, fuel, { ...close, y: 0.7 })).toEqual(['FUEL', 'SCRAP']);
    expect(words(0.1, fuel, close), 'the later one gives way').toEqual(['FUEL']);
  });

  it('keep to the middle of the picture, where no panel is', () => {
    const { words } = setUp();
    expect(words(0, thing('FUEL', 'a', 0.5, 0.05), thing('ROCK', 'b', 0.99, 0.5))).toEqual([]);
  });
});
