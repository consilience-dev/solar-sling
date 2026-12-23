import { describe, expect, it } from 'vitest';
import type { HoldPicture } from '../view/picture';
import { tickGap, toneNote } from './sound';

const ends = [0.7 / 2.4, 1.4 / 2.4] as const;
const hold = (tension: number): HoldPicture => ({
  stage: tension < ends[0] ? 'white' : tension < ends[1] ? 'gold' : 'red',
  tension,
  ends,
  max: tension > 0.75,
  isLast: false,
  isWaiting: false,
  inWindow: false,
  windowAt: 0,
  windowHalf: 0.7,
});
const life = Array.from({ length: 100 }, (_, i) => hold(i / 100));

describe('the sound of the line', () => {
  it('climbs from the grab to the snap without a jump', () => {
    const notes = life.map(toneNote);
    notes.slice(1).forEach((note, i) => {
      expect(note).toBeGreaterThan(notes[i]!);
      expect(note - notes[i]!).toBeLessThan(0.5);
    });
  });
  it('ticks ever faster, and fastest just before the line snaps', () => {
    const gaps = life.map(tickGap);
    gaps.slice(1).forEach((gap, i) => {
      expect(gap).toBeLessThan(gaps[i]!);
    });
    expect(gaps.at(-1)).toBeLessThan(0.08);
  });
});
