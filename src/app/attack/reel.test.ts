import { describe, expect, it } from 'vitest';
import { TAKES } from '@/render/story/attack/script';
import { Reel } from './reel';

describe('the reel of takes', () => {
  it('goes from the end of one take straight to the start of the next', () => {
    const reel = new Reel([
      { shot: 'a', from: -5, long: 2 },
      { shot: 'b', from: 40, long: 3 },
    ]);
    expect(reel.end).toBe(5);
    expect(reel.at(0)).toEqual({ shot: 'a', moment: -5 });
    expect(reel.at(1.5)).toEqual({ shot: 'a', moment: -3.5 });
    expect(reel.at(2)).toEqual({ shot: 'b', moment: 40 });
    expect(reel.at(9)).toEqual({ shot: 'b', moment: 43 });
  });

  it('shows every take of the attack, never past its end', () => {
    const reel = new Reel(TAKES);
    const seen = new Set<string>();
    for (let t = 0; t < reel.end; t += 0.1) {
      const { shot, moment } = reel.at(t);
      const take = TAKES.find((k) => k.shot === shot)!;
      expect(moment).toBeGreaterThanOrEqual(take.from);
      expect(moment).toBeLessThanOrEqual(take.from + take.long);
      seen.add(shot);
    }
    expect(seen.size).toBe(TAKES.length);
  });
});
