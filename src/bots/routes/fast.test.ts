import { describe, expect, it } from 'vitest';
import { fastChecks, fastRoads } from './fast';
import { makeOneWay } from './one-way';
import type { Plan } from './pilot';
import type { Run } from './runs';
import { alone, type Effort, FULL, paceOf, tryPlan, trySteady } from './search';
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
  it('are found from a slow one in either sense, and no slow one is among them', async () => {
    const known = { perfect: [tryPlan(place, SLOW)], steady: [trySteady(place, SLOW)] };
    expect(paceOf('passing', known.perfect[0]!)).toBeLessThan(400);
    const { perfect, steady } = await fastRoads(alone(place), SMALL, known);
    expect(perfect.length).toBeGreaterThan(0);
    for (const t of [...perfect, ...steady])
      expect(Math.max(paceOf('passing', t), paceOf('inLight', t))).toBeGreaterThanOrEqual(500);
    expect(perfect.some((t) => paceOf('inLight', t) >= 500)).toBe(true);
  }, 60_000);

  it('are told from those that dive in fast and brake in the light', () => {
    const dive = tryPlan(place, { ...SLOW, speeds: [600, 560, 600] });
    const brakes = tryPlan(place, { ...SLOW, speeds: [600, 560, 600], charge: 4 });
    const speed = paceOf('passing', brakes);
    expect(paceOf('inLight', dive)).toBeGreaterThan(500);
    expect(speed).toBeGreaterThan(500);
    expect(paceOf('inLight', brakes)).toBeLessThan(speed - 100);
  });

  it('have to come within 3% of the best on the leg, and are there to read on the finish clock', () => {
    const run = (seconds: number, passing: number, inLight = passing): Run => ({
      name: `${seconds} s`,
      charge: 1,
      passing,
      inLight,
      finish: seconds,
      ship: seconds,
      shape: tryPlan(place, SLOW).shape,
    });
    const asked = (...runs: Run[]) => {
      const pilots = { perfect: runs, steady: runs };
      return fastChecks({ ...pilots, obvious: [], clear: { perfect: [], steady: [] } });
    };
    const near = asked(run(20, 300), run(20.5, 510));
    expect(near.map((c) => c.verdict)).toEqual(Array(8).fill('pass'));
    const held = near.filter((c) => c.isHeld);
    expect(held).toHaveLength(2);
    for (const { asks } of held) expect(asks).toMatch(/never falls below.*ship's clock/);
    // Fast at the nearest point, but slow in the light: not enough for the check that is held, only for the other.
    const dive = asked(run(20, 510, 250));
    expect(dive.map((c) => c.verdict)).toEqual([
      ...Array(4).fill('fail'),
      ...Array(4).fill('pass'),
    ]);
    expect(asked(run(20, 300), run(20.5, 490), run(20.7, 510))[0]!.verdict).toBe('fail');
    expect(asked(run(20, 300))[0]!.says).toMatch(/^no fast run arrives/);
  });
});
