import { describe, expect, it } from 'vitest';
import { clearRoads } from './clear';
import { makeOneWay } from './one-way';
import type { Plan } from './pilot';
import {
  alone,
  type Effort,
  FULL,
  isSameRoute,
  score,
  spareOf,
  tryPlan,
  trySteady,
} from './search';
import { placeOf } from './track';

const place = placeOf({ ...makeOneWay(), surfaces: [] });
/** Round the inside of the bend. The star's radius is 150, so a hand can hold 15 cu. */
const near = (over: number): Plan => {
  const out = (v: [number, number, number]) => {
    const share = (150 + over) / Math.hypot(...v);
    return v.map((x) => x * share) as [number, number, number];
  };
  return {
    mark: null,
    star: 0,
    first: out([135, 0, -234]),
    last: out([181, 0, -201]),
    isLong: false,
    laps: 0,
    speeds: [300, 160, 600],
    charge: 1,
    stays: 'round',
    brake: 'engine',
    isEarly: true,
    turns: ['sling', 'sling'],
    boosts: [0, 0, 0],
    second: null,
  };
};
const SMALL: Effort = {
  ...FULL,
  climbs: 4,
  tries: 15,
  finals: 2,
  finalTries: 15,
  leaders: 1,
  steadyClimbs: 2,
  steadyTries: 6,
};

describe('roads that graze no star', () => {
  it('counts what a flight has to spare over a tenth of the radius', () => {
    const t = tryPlan(place, near(100));
    expect(spareOf(t)).toBeCloseTo(t.flights[0]!.depth - 15, 6);
  });

  it('are found for both pilots from ones that graze it and ones that do not, and are never worse', async () => {
    const plans = [near(100), near(0)];
    const known = {
      perfect: plans.map((p) => tryPlan(place, p)),
      // Their hands are 60 cu off, so what grazes nothing for them is farther out.
      steady: [near(150), near(0)].map((p) => trySteady(place, p)),
    };
    expect(known.perfect.map((t) => spareOf(t) >= 0)).toEqual([true, false]);
    expect(known.steady.map((t) => spareOf(t) >= 0)).toEqual([true, false]);
    const { perfect, steady } = await clearRoads(alone(place), SMALL, known);
    for (const t of [...perfect.finish, ...perfect.ship, ...steady])
      expect(spareOf(t)).toBeGreaterThanOrEqual(0);
    expect(score('finish', perfect.finish[0]!)).toBeLessThanOrEqual(
      score('finish', known.perfect[0]!),
    );
    expect(steady.length).toBeGreaterThan(0);
    expect(Math.min(...steady.map((t) => score('ship', t)))).toBeLessThanOrEqual(
      score('ship', known.steady[0]!),
    );
    expect(perfect.finish.some((t) => isSameRoute(t.shape, known.perfect[0]!.shape))).toBe(true);
  }, 60_000);
});
