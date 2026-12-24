import { describe, expect, it } from 'vitest';
import { CROSSINGS, crossingSeconds } from './clocks';
import { depthChecks, depthLadder, kindOf, type Rung } from './depth';
import { makeOneWay } from './one-way';
import { type Plan, routePilot } from './pilot';
import { watch } from './quiet';
import { alone, depthOf, type Effort, FULL, score, type Tried, tryPlan } from './search';
import { placeOf } from './track';

const place = placeOf({ ...makeOneWay(), surfaces: [] });
/** Round the inside of the bend, 84 to 120 cu over a star of 150. */
const NEAR: Plan = {
  mark: null,
  star: 0,
  first: [135, 0, -234],
  last: [181, 0, -201],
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
/** The same, some 1.7 radii of the star farther out, where its light is weak. */
const lifted: Plan = { ...NEAR, first: [270, 0, -468], last: [362, 0, -402] };
const SMALL: Effort = { ...FULL, climbs: 2, tries: 15, finals: 2, finalTries: 15, leaders: 1 };

const inLight = { engine: 1, brake: 0, sling: 0, coast: 0 };

describe('the depth ladder', () => {
  it('holds a ship outside each distance, and never does better farther out', async () => {
    const near = tryPlan(place, NEAR);
    const { rungs } = await depthLadder(place, alone(place), SMALL, [near]);
    expect(rungs.map((r) => r.radii)).toEqual([null, 1.1, 1.3, 1.7, 2.5, 3.5]);
    const { radius } = place.stars[0]!;
    for (const { radii, tried } of rungs)
      if (radii !== null && tried)
        expect(depthOf(tried)).toBeGreaterThanOrEqual((radii - 1) * radius);
    // The one plan that it began with is too deep for the outer rungs, so they had to be found.
    expect(depthOf(near)).toBeLessThan(1.5 * radius);
    expect(rungs[4]!.tried).not.toBeNull();
    const legs = rungs.map((r) => (r.tried ? score('ship', r.tried) : Number.POSITIVE_INFINITY));
    expect(legs).toEqual([...legs].sort((a, b) => a - b));
  }, 60_000);

  it('names a line by what the hands do in the light for the longest time', () => {
    expect(kindOf({ engine: 1.5, brake: 0.5, sling: 0, coast: 1 })).toMatch(
      /^engine \(1.50 s engine/,
    );
    expect(kindOf({ engine: 0.2, brake: 0.5, sling: 0, coast: 0.1 })).toMatch(/^braking/);
    expect(kindOf({ engine: 0.2, brake: 0.5, sling: 0, coast: 0.8 })).toMatch(/^coasting/);
    expect(kindOf({ engine: 0.2, brake: 0, sling: 0.9, coast: 0.1 })).toMatch(/^on the sling/);
    expect(kindOf({ engine: 0, brake: 0, sling: 0, coast: 0 })).toBe('never in the light');
  });

  it('sees what the hands do in the light on a road far from the star too', () => {
    const { inLight: far } = watch(place, routePilot(place, lifted), undefined, null);
    expect(far.engine + far.brake + far.sling + far.coast).toBeGreaterThan(0.5);
  });

  it('knows when the gate opens', () => {
    const [f] = tryPlan(place, { ...NEAR, charge: 3 }).flights;
    expect(f!.arrived).toBe(true);
    expect(f!.charge).toBeGreaterThan(2);
    expect(f!.opened).toBeLessThan(f!.seconds - 1);
  });

  it('asks for 8% over 2.5 radii, 3% for each step, and no rest longer than 3 s', () => {
    const near = tryPlan(place, NEAR);
    const rung = (radii: number | null, leg: number, idle = 0): Rung => {
      const flight = {
        ...near.flights[0]!,
        seconds: leg - crossingSeconds(1, CROSSINGS[0]),
        charge: 1,
      };
      return { radii, idle, inLight, tried: { ...near, flights: [flight] } as Tried };
    };
    const ladder = (legs: number[], idle = 0) =>
      Object.fromEntries(
        depthChecks([
          rung(null, legs[0]!),
          ...[1.1, 1.3, 1.7, 2.5, 3.5].map((r, i) => rung(r, legs[i + 1]!, i === 4 ? idle : 0)),
        ]).map((c) => [c.id, c.verdict]),
      );
    expect(ladder([19, 19, 20, 21, 22, 23])).toEqual({ C5a: 'pass', C5b: 'pass', C5c: 'pass' });
    expect(ladder([20, 20, 20, 21, 21.7, 23]).C5a).toBe('fail');
    expect(ladder([19, 19, 20, 20.5, 22, 23]).C5b).toBe('fail');
    expect(ladder([19, 19, 20, 21, 22, 23], 3.1).C5c).toBe('fail');
  });

  it('passes when nobody arrives from far out', () => {
    const near = tryPlan(place, NEAR);
    const at = (radii: number | null, tried: Tried | null): Rung => ({
      radii,
      tried,
      idle: 0,
      inLight,
    });
    const rungs = [
      at(null, near),
      at(1.1, near),
      at(1.3, null),
      at(1.7, null),
      at(2.5, null),
      at(3.5, null),
    ];
    const [a, b] = depthChecks(rungs);
    expect([a!.verdict, a!.says]).toEqual(['pass', 'no road out there arrives']);
    expect(b!.verdict).toBe('pass');
    expect(b!.says).not.toMatch(/NaN|Infinity/);
  });
});
