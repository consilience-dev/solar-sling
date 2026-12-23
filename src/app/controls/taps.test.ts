import { describe, expect, it } from 'vitest';
import { Taps } from './taps';

/** What each of the next steps sees of a key. */
const steps = (taps: Taps, count: number, code = 'KeyF'): boolean[] =>
  Array.from({ length: count }, () => {
    taps.step();
    return taps.keys.has(code);
  });

describe('taps', () => {
  it('keeps a press that was let go before the next step', () => {
    const taps = new Taps();
    taps.change('KeyF', true);
    taps.change('KeyF', false);
    expect(steps(taps, 3)).toEqual([true, false, false]);
  });

  it('shows the gap when a held key is let go and pressed again between two steps', () => {
    const taps = new Taps();
    taps.change('KeyF', true);
    expect(steps(taps, 1)).toEqual([true]);
    taps.change('KeyF', false);
    taps.change('KeyF', true);
    expect(steps(taps, 3)).toEqual([false, true, true]);
  });

  it('takes the repeats of a held key for one press', () => {
    const taps = new Taps();
    for (let i = 0; i < 5; i++) taps.change('KeyF', true);
    taps.change('KeyF', false);
    expect(steps(taps, 3)).toEqual([true, false, false]);
  });

  it('forgets a tap from before the flight but keeps what is still held', () => {
    const taps = new Taps();
    taps.change('KeyF', true);
    taps.change('KeyF', false);
    taps.change('Space', true);
    taps.settle();
    expect(steps(taps, 1)).toEqual([false]);
    expect(taps.keys.has('Space')).toBe(true);
  });
});
