import { describe, expect, it } from 'vitest';
import { Coach } from './coach';

describe('dodge hints', () => {
  it('prompts while the ring is up, for the first three rocks only', () => {
    const coach = new Coach();
    const seen = Array.from({ length: 5 }, () => {
      const up = [coach.rock(true, true, 0.1), coach.rock(true, true, 0.1)];
      expect(coach.rock(false, true, 1)).toBe(false);
      return up;
    });
    expect(seen.map(([first, second]) => first && second)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(coach.shown).toBe(3);
  });

  it('takes a ring that flickers for one rock, and stops when the dodge is used', () => {
    const coach = new Coach();
    coach.rock(true, true, 0.1);
    expect(coach.rock(false, true, 0.1)).toBe(true);
    coach.rock(true, true, 0.1);
    expect(coach.shown).toBe(1);
    expect(coach.rock(true, false, 0.1)).toBe(false);
  });

  it('explains three skims, and counts the hints of each flight', () => {
    const coach = new Coach();
    expect([1, 2, 3, 4].map(() => coach.skim())).toEqual([true, true, true, false]);
    expect(coach.shown).toBe(3);
    coach.newFlight();
    expect(coach.shown).toBe(0);
  });
});
