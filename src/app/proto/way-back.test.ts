import { describe, expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { momentum } from '@/sim';
import { buildCourse, chooseCourse, LADDER, LIGHTHOUSE_AT } from './courses';
import { defaultTuning } from './ghost-race';
import { backPrompt } from './way-back';

await fetchAllMaps();

const words = (s: Readonly<momentum.Flight>): string | undefined =>
  backPrompt(s, 'B')
    ?.map((part) => (typeof part === 'string' ? part : 'key' in part ? part.key : part.alarm))
    .join('');

const launch = (number: number): momentum.Flight => {
  const leg = buildCourse(chooseCourse(number, 1));
  return momentum.createFlight(leg, 0.8, defaultTuning(leg, {}));
};
const step = (s: momentum.Flight, input = momentum.idle()) =>
  momentum.stepFlight(s, input, 1 / 120);

describe('the way back', () => {
  it('has a line for each reason, and none while it does not work', () => {
    const s = launch(LADDER[0]!);
    step(s);
    expect(s.offer).toBeNull();
    expect(words(s)).toBeUndefined();
    s.offer = 'away';
    expect(words(s)).toBe('Lost the ring? Hold B to go back to the start.');
    s.offer = null;
    const pilot = momentum.carefulPilot({ cruise: 150 });
    while (s.gates === 0 && s.seconds < 60) step(s, pilot(s));
    expect(s.gates).toBe(1);
    const lines = (['missed', 'away', 'empty'] as const).map((offer) => words({ ...s, offer }));
    expect(lines).toEqual([
      'Missed. Hold B to go back to the last ring.',
      'Lost the ring? Hold B to go back to the last one.',
      'Tank empty. Hold B to go back to the last ring.',
    ]);
  });

  it('is there at the star once the tank is empty and the ship is slow', () => {
    const s = launch(LIGHTHOUSE_AT);
    s.leg.mist = [];
    s.fuel = s.vx = s.vy = s.vz = 0;
    step(s);
    expect(words(s)).toBe('Tank empty. Hold B to go back to the start.');
  });
});
