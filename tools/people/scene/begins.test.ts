import { describe, expect, it } from 'vitest';
import { begins } from './begins.js';

describe('making him ready for a cut', () => {
  it('begins anew for another cut, and when the same cut comes again', () => {
    expect(begins({ cut: null, now: 0 }, 2)).toBe(true);
    expect(begins({ cut: 1, now: 0 }, 2)).toBe(true);
    expect(begins({ cut: 2, now: 4 }, 2)).toBe(true);
  });
  it('goes on while he is on the way there', () => {
    expect(begins({ cut: 2, now: 1.6 }, 2)).toBe(false);
  });
  // 1c, 13a (without him) and 13b begin at the same second of his. He then stepped on from minus infinity without end.
  it('begins anew after a shot without him, though the cut is at the same second', () => {
    expect(begins({ cut: 2, now: Number.NEGATIVE_INFINITY }, 2)).toBe(true);
  });
});
