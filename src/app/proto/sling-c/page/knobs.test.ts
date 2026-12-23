import { expect, it } from 'vitest';
import { TUNING } from '../tuning';
import { Knobs, type Tables } from './knobs';

const tables = () => {
  const { difficulty, board } = structuredClone(TUNING);
  return { difficulty, board, pure: false } satisfies Tables;
};

it('scales a column for every system and finds its way back', () => {
  const t = tables();
  const { home, after } = t.board.gate;
  const knobs = new Knobs(t);
  knobs.set('gate', 0.5);
  knobs.set('gate', 2);
  expect(t.board.gate).toEqual({ home: 2 * home, after: after.map((w) => 2 * w) });
  knobs.set('gate', 1);
  expect(t.board.gate).toEqual({ home, after });
});

it('leaves no fuel anywhere without the engine, and brings boost in the third system', () => {
  const t = tables();
  const knobs = new Knobs(t);
  expect(t.pure).toBe(true);
  expect(t.board.systems.every((s) => s.fuel === 0)).toBe(true);
  expect(t.difficulty.every((d) => d.fuelStart === 0)).toBe(true);
  expect(t.difficulty.map((d) => d.boostMax > 0)).toEqual([false, false, true, true]);
  expect(t.board.systems.map((s) => s.boost > 0)).toEqual([false, false, true, true]);
  expect(knobs.list.map((k) => k.key)).toEqual(['gate', 'hitLoss', 'bend', 'starShares']);
});

it('steers from home on with the engine, and keeps what the sliders say', () => {
  const t = tables();
  const { push } = t.difficulty[2]!;
  const knobs = new Knobs(t);
  knobs.set('push', 2);
  knobs.setEngine(true);
  expect(t.pure).toBe(false);
  expect(t.difficulty.every((d) => d.push === 2 * push)).toBe(true);
  expect(t.difficulty[0]!.fuelStart).toBeGreaterThan(0);
  expect(t.board.systems.map((s) => s.fuel > 0)).toEqual([false, false, true, true]);
  expect(t.board.systems.map((s) => s.boost > 0)).toEqual([false, false, false, true]);
});
