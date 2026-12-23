import { expect, it } from 'vitest';
import { Arc } from './arc';

it('grows only when the pickup has arrived, and says so once', () => {
  const arc = new Arc();
  arc.reset(0.2);
  arc.expect();
  expect(arc.update(0.5, 0.1)).toBe(false);
  expect(arc.level).toBe(0.2);
  expect(arc.update(0.5, 0.15)).toBe(true);
  expect(arc.pulse).toBe(1);
  expect(arc.level).toBeGreaterThan(0.2);
  for (let i = 0; i < 60; i++) expect(arc.update(0.5, 1 / 60)).toBe(false);
  expect(arc.level).toBeCloseTo(0.5, 2);
});

it('shows what is spent at once', () => {
  const arc = new Arc();
  arc.reset(1);
  arc.update(0.6, 1 / 60);
  expect(arc.level).toBe(0.6);
});
