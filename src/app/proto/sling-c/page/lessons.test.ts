import { describe, expect, it } from 'vitest';
import { type LessonId, lessonDue, type Moment } from './lessons';

const calm: Moment = {
  held: false,
  inReach: false,
  ripe: false,
  winding: false,
  sinceSling: 5,
  quiet: 5,
  boostLeft: true,
  sees: { star: false, drops: false, orb: false, gate: false },
};
const all = { star: true, drops: true, orb: true, gate: true };
const after = (...ids: LessonId[]) => new Set<LessonId>(ids);

describe('the lesson that is due', () => {
  it('starts with the hold, and only when a world is in reach', () => {
    expect(lessonDue({ ...calm, sees: all }, after())).toBeNull();
    expect(lessonDue({ ...calm, inReach: true }, after())).toBe('hold');
  });
  it('says let go only when letting go is right', () => {
    const given = after('hold');
    expect(lessonDue({ ...calm, held: true }, given)).toBeNull();
    expect(lessonDue({ ...calm, held: true, ripe: true }, given)).toBe('release');
  });
  it('goes on for a player who holds the key before the first world is in reach', () => {
    expect(lessonDue({ ...calm, held: true, ripe: true }, after())).toBe('release');
  });
  it('waits for the thing to be on the screen', () => {
    const given = after('hold', 'release', 'ladder');
    expect(lessonDue(calm, given)).toBeNull();
    expect(lessonDue({ ...calm, sees: { ...calm.sees, orb: true } }, given)).toBe('orb');
  });
  it('leaves the player alone near a world, right after a sling and right after a lesson', () => {
    const given = after('hold', 'release', 'ladder');
    expect(lessonDue({ ...calm, sees: all }, given)).toBe('blocked');
    for (const busy of [{ inReach: true }, { sinceSling: 0.2 }, { quiet: 0.2 }])
      expect(lessonDue({ ...calm, sees: all, ...busy }, given)).toBeNull();
  });
  it('teaches boost on the line after the orb, and only with a charge to use', () => {
    const on: Moment = { ...calm, held: true, winding: true };
    expect(lessonDue(on, after('hold', 'release'))).toBeNull();
    expect(lessonDue(on, after('hold', 'release', 'orb'))).toBe('boost');
    expect(lessonDue({ ...on, boostLeft: false }, after('hold', 'release', 'orb'))).toBeNull();
  });
});
