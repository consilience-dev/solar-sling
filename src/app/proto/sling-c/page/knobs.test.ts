import { expect, it } from 'vitest';
import { TUNING } from '../tuning';
import { Knobs } from './knobs';

it('scales a column for every system and finds its way back', () => {
  const difficulty = [
    { burn: 4, starShares: [0.3, 0.6] },
    { burn: 5, starShares: [0.3, 0.6] },
  ];
  const board = { gate: { home: 30, after: [20, 10] }, systems: [{ fuel: 0 }, { fuel: 3 }] };
  const knobs = new Knobs({ difficulty, board });
  expect(knobs.list.map((k) => k.key)).toEqual(['gate', 'burn', 'fuelOnBoard', 'starShares']);
  knobs.set('gate', 0.5);
  knobs.set('gate', 2);
  knobs.set('burn', 3);
  expect(board.gate).toEqual({ home: 60, after: [40, 20] });
  expect(difficulty.map((d) => d.burn)).toEqual([12, 15]);
  knobs.set('gate', 1);
  expect(board.gate).toEqual({ home: 30, after: [20, 10] });
  expect(knobs.scale('burn')).toBe(3);
});

it('finds its numbers in the rules', () => {
  const keys = new Knobs().list.map((k) => k.key);
  expect(keys).toEqual(expect.arrayContaining(['push', 'burn', 'fuelStart', 'hitLoss', 'bend']));
  expect(TUNING.difficulty.length).toBeGreaterThan(0);
});
