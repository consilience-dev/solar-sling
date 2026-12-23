import { describe, expect, it } from 'vitest';
import {
  canRace,
  defaultRivals,
  gapAt,
  gapText,
  isBetter,
  type Rival,
  type RunResult,
  versusText,
} from './race';
import type { GhostRun, Rung } from './types';

const result = (seconds: number, missed = 0, arrived = true): RunResult => ({
  seconds,
  missed,
  arrived,
});

/** Only what the race looks at. */
function rival(id: string, from: Rival['from'], how: RunResult, more: Partial<Rival> = {}): Rival {
  const rung = (from === 'simulated' ? id : 'player') as Rung;
  const run = {
    pilot: { name: id, rung, when: 0 },
    rules: { changed: false },
    events: [{ step: 600, name: 'ring', index: 2, way: [0, 0, 0] }],
  } as unknown as GhostRun;
  return { id, from, run, result: how, fit: 'same', ...more };
}

const LADDER = [
  rival('cadet', 'simulated', result(50)),
  rival('pilot', 'simulated', result(40)),
  rival('ace', 'simulated', result(33)),
];

describe('which ghosts are on', () => {
  it('is the Pilot before there is a best', () => {
    expect(defaultRivals(LADDER)).toEqual(['pilot']);
    expect(defaultRivals([])).toEqual([]);
  });

  it('is the best and the next one up', () => {
    const withBest = (how: RunResult): string[] =>
      defaultRivals([...LADDER, rival('mine', 'best', how), rival('old', 'last', result(60))]);
    expect(withBest(result(55))).toEqual(['mine', 'cadet']);
    expect(withBest(result(45))).toEqual(['mine', 'pilot']);
    expect(withBest(result(30))).toEqual(['mine']);
    // Fast, but past the rings: the slowest clean ghost is still ahead.
    expect(withBest(result(30, 4))).toEqual(['mine', 'cadet']);
  });

  it('leaves out runs that no longer fit, practice, and flights that never arrived', () => {
    expect(canRace(rival('a', 'pasted', result(40), { fit: 'settings' }))).toBe(true);
    expect(canRace(rival('a', 'pasted', result(40), { fit: 'rules' }))).toBe(false);
    expect(canRace(rival('a', 'pasted', result(40), { fit: 'course' }))).toBe(false);
    expect(canRace(rival('a', 'pasted', result(40, 0, false)))).toBe(false);
    const practice = rival('a', 'best', result(20));
    practice.run.rules.changed = true;
    expect(canRace(practice)).toBe(false);
    expect(defaultRivals([...LADDER, practice])).toEqual(['pilot']);
  });
});

describe('comparing flights', () => {
  it('puts arriving before rings and rings before time', () => {
    expect(isBetter(result(60), result(30, 1))).toBe(true);
    expect(isBetter(result(60, 3), result(10, 0, false))).toBe(true);
    expect(isBetter(result(30), result(31))).toBe(true);
    expect(isBetter(result(30), result(30))).toBe(false);
  });

  it('gives the gap at a ring, and none for a ring the ghost flew past', () => {
    const { run } = LADDER[0]!;
    expect(gapAt(run, 2, 6.2)).toBeCloseTo(1.2);
    expect(gapAt(run, 1, 6.2)).toBeNull();
    expect([gapText(1.24), gapText(-0.4), gapText(0.02)]).toEqual([
      '+1.2 s',
      '\u22120.4 s',
      'level',
    ]);
  });

  it('says it in words', () => {
    const words = (mine: RunResult, theirs = result(40)): string =>
      versusText(mine, theirs, 'the Pilot');
    expect(words(result(39.2))).toBe('You beat the Pilot by 0.8 s.');
    expect(words(result(41))).toBe('The Pilot beat you by 1.0 s.');
    expect(words(result(40.01))).toBe('You and the Pilot arrived together.');
    expect(words(result(35, 2))).toBe(
      'You arrived 5.0 s before the Pilot, but you missed 2 rings.',
    );
    expect(words(result(45, 1))).toBe('The Pilot beat you by 5.0 s, and you missed 1 ring.');
    expect(words(result(45), result(40, 1))).toBe('You beat the Pilot, who missed 1 ring.');
    expect(words(result(45, 0, false))).toBe('The Pilot arrived in 40.0 s.');
  });
});
