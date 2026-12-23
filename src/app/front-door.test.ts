import { describe, expect, it } from 'vitest';
import { isClassic } from './front-door';

describe('front door', () => {
  it.each([
    ['?classic', ''],
    ['?classic&layers=4', ''],
    ['?debug=1&classic', ''],
    ['', '#classic'],
  ])('opens the earlier game at %s%s', (search, hash) => {
    expect(isClassic(search, hash)).toBe(true);
  });

  it.each([
    ['', ''],
    ['?mist', ''],
    ['', '#manual'],
    ['?course=classic', ''],
  ])('opens the race at "%s%s"', (search, hash) => {
    expect(isClassic(search, hash)).toBe(false);
  });
});
