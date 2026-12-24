import { describe, expect, it } from 'vitest';
import { YARD } from '@/gen/light/yard';
import { light } from '@/sim';
import { etaText, eventText, resultLine } from './words';

describe('the words of the yard', () => {
  it('sums a flight up in one line', () => {
    const f = light.createYardFlight(YARD, 1);
    Object.assign(f, { taken: [true, false, true], touches: 1, topLevel: 2.34 });
    Object.assign(f.ship, { seconds: 31.26, outside: 60 });
    expect(resultLine(f, 1, 'hand')).toBe(
      'The yard v1 · gates 2 of 7 · your clock 31.3 s · outside 60.0 s · arrived at level 1, top level 2.3 · too close 1 time',
    );
    expect(resultLine(f, 1, 'computer')).toContain('flown by the computer');
  });

  it('gives the way to a gate in seconds aboard, and nothing for a ship that hangs still', () => {
    expect(etaText(2400, 1200)).toBe('2.0 s');
    expect(etaText(2400, 0)).toBe('');
  });

  it('names the body that the ship came too close to', () => {
    expect(eventText({ type: 'touch', body: 0 }, YARD)).toBe(
      'Too close to the giant. Back to the last gate.',
    );
    expect(eventText({ type: 'gate', gate: 1, isTaken: false, level: 2 }, YARD)).toBe(
      'Missed gate 2',
    );
  });
});
