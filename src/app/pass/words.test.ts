import { describe, expect, it } from 'vitest';
import { light } from '@/sim';
import { endText, shareText } from './words';

describe('the words of the pass', () => {
  it('never calls a ship as fast as light', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(shareText)).toEqual([
      ...['0%', '60%', '88%', '97%', '99.2%', '99.8%', '99.9992%'],
    ]);
  });

  it('says how the pass ended', () => {
    const p = light.createHolePass(1000, 3, 90);
    Object.assign(p, { end: 'past', turned: 89.7, nearest: 2.37 });
    Object.assign(p.ship, { seconds: 11.04, outside: 60 });
    expect(endText(p)).toBe(
      'It turned you 90°, at 2.4 times its radius. 11.0 s for you, 60.0 s outside.',
    );
    expect(endText({ ...p, turned: 361 })).toContain('right round');
    expect(endText({ ...p, end: 'caught' })).toContain('Too close');
  });
});
