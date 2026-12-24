import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { buildCourse, chooseCourse, LADDER, LIGHTHOUSE_AT } from './courses';
import { defaultTuning } from './ghost-race';
import { backOffer, backPrompt } from './way-back';

const words = (offer: ReturnType<typeof backOffer>): string =>
  backPrompt(offer, 'B')
    .map((part) => (typeof part === 'string' ? part : part.key))
    .join('');

const launch = (number: number): momentum.Flight => {
  const leg = buildCourse(chooseCourse(number, 1));
  return momentum.createFlight(leg, 0.8, defaultTuning(leg, {}));
};

describe('the way back', () => {
  it('leads to the start until there is a ring to go back to', () => {
    const s = launch(LADDER[0]!);
    momentum.stepFlight(s, momentum.idle(), 1 / 120);
    expect(words(backOffer(s))).toBe('Lost the ring? Hold B to go back to the start.');
    const pilot = momentum.carefulPilot({ cruise: 150 });
    while (s.gates === 0 && s.seconds < 60) momentum.stepFlight(s, pilot(s), 1 / 120);
    expect(s.gates).toBe(1);
    expect(words(backOffer(s))).toBe('Lost the ring? Hold B to go back to the last one.');
    s.fuel = 0;
    expect(words(backOffer(s))).toBe('Tank empty. Hold B to go back to the last ring.');
  });

  it('is there at the star once the tank is empty', () => {
    const s = launch(LIGHTHOUSE_AT);
    s.fuel = 0;
    expect(words(backOffer(s))).toBe('Tank empty. Hold B to go back to the start.');
  });
});
