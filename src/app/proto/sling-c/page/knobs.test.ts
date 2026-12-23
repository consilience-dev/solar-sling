import { expect, it } from 'vitest';
import { boardKnobs } from '../systems';
import { TUNING } from '../tuning';
import { hasArrived } from './arrivals';
import { Knobs, type Tables } from './knobs';

const tables = () => {
  const { difficulty, board } = structuredClone(TUNING);
  return { difficulty, board, pure: false } satisfies Tables;
};

it('scales a column for every system and finds its way back', () => {
  const t = tables();
  const { home, after } = structuredClone(t.board.gate);
  const knobs = new Knobs(t);
  knobs.set('gate', 0.5);
  knobs.set('gate', 2);
  expect(t.board.gate).toEqual({ home: 2 * home, after: after.map((w) => 2 * w) });
  knobs.set('gate', 1);
  expect(t.board.gate).toEqual({ home, after });
});

it('has every column of the table, and those of the engine only with the engine', () => {
  const t = tables();
  const knobs = new Knobs(t);
  expect(knobs.list(false).map((k) => k.key)).toEqual(['gate', 'hitLoss', 'bend', 'starShares']);
  expect(knobs.list(true)).toHaveLength(8);
  for (const { key } of knobs.list(true)) {
    const before = JSON.stringify(t);
    knobs.set(key, 2);
    expect(JSON.stringify(t), key).not.toBe(before);
  }
});

it('agrees with the boards on what each system brings', () => {
  const was = TUNING.pure;
  const knobs = new Knobs();
  for (const hasEngine of [false, true]) {
    knobs.setEngine(hasEngine);
    for (let i = 0; i < 5; i++) {
      const board = boardKnobs(i);
      expect(board.fuel > 0, `fuel in ${i}`).toBe(hasArrived('drops', i, hasEngine));
      expect(board.boost > 0, `boost in ${i}`).toBe(hasArrived('boost', i, hasEngine));
      expect(board.rocks > 0, `rocks in ${i}`).toBe(hasArrived('rocks', i, hasEngine));
    }
  }
  TUNING.pure = was;
});
