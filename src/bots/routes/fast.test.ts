import { describe, expect, it } from 'vitest';
import { fastChecks, fastRoads } from './fast';
import { makeOneWay } from './one-way';
import type { Plan } from './pilot';
import type { Run } from './runs';
import { alone, type Effort, FULL, passingOf, tryPlan, trySteady } from './search';
import { placeOf } from './track';

const place = placeOf({ ...makeOneWay(), surfaces: [] });
/** Slowly over the star. */
const SLOW: Plan = {
  mark: null,
  star: 0,
  first: [148, 148, 0],
  last: [176, 114, 0],
  isLong: false,
  laps: 0,
  speeds: [300, 160, 600],
  charge: 1,
  stays: 'round',
  brake: 'engine',
  isEarly: true,
  turns: ['engine', 'engine'],
  boosts: [0, 0, 0],
  second: null,
};
const SMALL: Effort = {
  ...FULL,
  climbs: 2,
  tries: 40,
  finals: 1,
  finalTries: 40,
  leaders: 1,
  steadyClimbs: 1,
  steadyTries: 15,
};

describe('roads that keep full speed in the light', () => {
  it('are found from a slow one, and no slow one is among them', async () => {
    const known = { perfect: [tryPlan(place, SLOW)], steady: [trySteady(place, SLOW)] };
    expect(passingOf(known.perfect[0]!)).toBeLessThan(400);
    const { perfect, steady } = await fastRoads(alone(place), SMALL, known);
    expect(perfect.length).toBeGreaterThan(0);
    for (const t of [...perfect, ...steady]) expect(passingOf(t)).toBeGreaterThanOrEqual(500);
  }, 60_000);

  it('are none that brake in the light, however fast they are at the nearest point', () => {
    const dive = tryPlan(place, { ...SLOW, speeds: [600, 560, 600] });
    const brakes = tryPlan(place, { ...SLOW, speeds: [600, 560, 600], charge: 4 });
    const { speed } = brakes.shape;
    expect(passingOf(dive)).toBeGreaterThan(500);
    expect(speed).toBeGreaterThan(500);
    expect(passingOf(brakes)).toBeLessThan(speed - 100);
  });

  it('have to come within 3% of the best on the leg, and are there to read on the finish clock', () => {
    const run = (seconds: number, passing: number): Run => ({
      name: `${seconds} s`,
      charge: 1,
      passing,
      finish: seconds,
      ship: seconds,
      shape: tryPlan(place, SLOW).shape,
    });
    const asked = (...runs: Run[]) => {
      const pilots = { perfect: runs, steady: runs };
      return fastChecks({ ...pilots, obvious: [], clear: { perfect: [], steady: [] } });
    };
    const near = asked(run(20, 300), run(20.5, 510));
    expect(near.map((c) => c.verdict)).toEqual(['pass', 'pass', 'pass', 'pass']);
    expect(near.map((c) => c.isHeld)).toEqual([true, false, true, false]);
    expect(asked(run(20, 300), run(20.5, 490), run(20.7, 510))[0]!.verdict).toBe('fail');
    expect(asked(run(20, 300))[0]!.says).toMatch(/^no fast run arrives/);
  });
});
