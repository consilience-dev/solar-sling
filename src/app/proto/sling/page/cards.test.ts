import { expect, it } from 'vitest';
import { formatShort } from '../view/ladder';
import { formatTime } from './cards';

it('writes a time as minutes, seconds and tenths', () => {
  expect(formatTime(0)).toBe('0:00.0');
  expect(formatTime(67.38)).toBe('1:07.3');
  expect(formatTime(59.99)).toBe('0:59.9');
  expect(formatTime(120)).toBe('2:00.0');
});

it('says how much was missing to a mark, never nothing', () => {
  expect(formatShort(1.47 - 1e-6)).toBe('0.1%');
  expect(formatShort(0.31)).toBe('60%');
  expect(formatShort(2)).toBe('2.6%');
});
