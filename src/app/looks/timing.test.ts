import { expect, test } from 'vitest';
import { lineOf, median, verdict } from './timing';

test('one slow frame does not spoil the result', () => {
  expect(median([5, 90, 4, 6, 5])).toBe(5);
});

test('a look passes only with room left for the rest of the game', () => {
  const found = (drawn: number, light: number) => ({ name: 'Star', bare: 2, drawn, light });
  expect(verdict(found(9, 5))).toBe('Runs as drawn');
  expect(verdict(found(20, 8))).toBe('Runs when simplified');
  expect(verdict(found(15, 14))).toBe('Just runs, no room left');
  expect(verdict(found(40, 30))).toBe('Too heavy yet');
});

test('the line to copy has every number', () => {
  const line = lineOf([{ name: 'Star', bare: 2, drawn: 9.04, light: 5 }], '1920 × 1080', 'M5');
  expect(line).toBe(
    'Look test, 1920 × 1080, M5\nStar: 9.0 ms as drawn, 5.0 simplified, 2.0 without',
  );
});
