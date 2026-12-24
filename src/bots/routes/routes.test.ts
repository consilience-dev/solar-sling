import { describe, expect, it } from 'vitest';
import { makeLighthouse } from '@/gen/momentum';
import { momentum } from '@/sim';
import { fly, nameOfSide } from './fly';
import { length } from './maths';
import { PERFECT, type Plan, routePilot } from './pilot';
import { watch } from './quiet';
import { isSameRoute, obviousPlans, STEADY, secondsOn, tryPlan } from './search';
import { ENTRY_W, fromStar, placeOf, SHIP } from './track';

const lighthouse = placeOf(makeLighthouse());

/** Round the inside of the Lighthouse's bend, as the search found it for a steady pilot. */
const KNOWN: Plan = {
  first: [138, -139, -317],
  last: [237, -107, -447],
  isLong: false,
  laps: 0,
  speeds: [600, 170, 600],
  charge: 1,
  brake: 'engine',
  isEarly: true,
  slings: [true, true],
  boosts: [3, 0, 0],
};

describe('a searching pilot', () => {
  it('only does what a pad can, so its flight comes out the same from its hands alone', () => {
    const pilot = routePilot(lighthouse, KNOWN);
    const hands: momentum.FlightInput[] = [];
    const flown = fly(lighthouse, (s) => {
      const input = pilot(s);
      hands.push({ ...input });
      return input;
    });
    expect(flown).toMatchObject({ arrived: true, hits: 0 });
    for (const { pitch, yaw, roll } of hands)
      for (const stick of [pitch, yaw, roll]) expect(Math.abs(stick)).toBeLessThanOrEqual(1);
    // The rules of the game with no pilot of ours in them.
    const s = momentum.createFlight(makeLighthouse(), ENTRY_W, { ...SHIP });
    for (const input of hands) momentum.stepFlight(s, input);
    expect(s.outcome).toBe('arrived');
    expect(s.seconds).toBe(flown.seconds);
    expect(s.charge).toBe(flown.charge);
  });

  it('stays in the light until it has the charge that it wants', () => {
    const some = fly(lighthouse, routePilot(lighthouse, KNOWN));
    const more = fly(lighthouse, routePilot(lighthouse, { ...KNOWN, charge: 4 }));
    expect(more.arrived).toBe(true);
    expect(more.charge).toBeGreaterThan(3.5);
    expect(more.seconds).toBeGreaterThan(some.seconds);
    expect(secondsOn('ship', more) - more.seconds).toBeLessThan(
      secondsOn('ship', some) - some.seconds,
    );
  });

  it('is late when it is steady', () => {
    const first = (skill: typeof PERFECT): number => {
      const pilot = routePilot(lighthouse, KNOWN, skill);
      let at = -1;
      fly(
        lighthouse,
        (s) => {
          const input = pilot(s);
          if (at < 0 && input.sling) at = s.seconds;
          return input;
        },
        { most: 20 },
      );
      return at;
    };
    expect(first(STEADY)).toBeGreaterThan(first(PERFECT) + 0.1);
  });

  it('knows an obvious way that arrives without a scratch', () => {
    const [best] = obviousPlans(lighthouse)
      .map((plan) => tryPlan(lighthouse, plan))
      .filter(({ flights: [f] }) => f!.arrived && f!.hits === 0)
      .sort((a, b) => a.flights[0]!.seconds - b.flights[0]!.seconds);
    expect(nameOfSide(best!.shape.side)).toBe('in front');
  });
});

describe('a stretch with nothing to do', () => {
  it('finds the time in which a pilot only coasts', () => {
    // Straight at the star from the start, with hands off until it is near.
    const { from, to, heights, isBefore } = watch(lighthouse, () => momentum.idle()).quiet;
    expect(from).toBeLessThan(0.1);
    expect(to).toBeGreaterThan(4);
    expect(heights[1]).toBeLessThan(heights[0]);
    expect(isBefore).toBe(true);
  });

  it('knows a turn for something to do', () => {
    const { quiet: spin } = watch(lighthouse, () => ({ ...momentum.idle(), yaw: 1 }));
    expect(spin.to - spin.from).toBeLessThan(1);
  });
});

describe('a burn to the side', () => {
  it('counts on the way out only, and a coasting nose does not', () => {
    const out = (hands: Partial<momentum.FlightInput>) => {
      const pilot = routePilot(lighthouse, KNOWN);
      let nearest = Number.POSITIVE_INFINITY;
      let isOut = false;
      return watch(lighthouse, (s) => {
        // This plan passes outside the bright light.
        const far = length(fromStar(lighthouse, s));
        isOut ||= far > nearest;
        nearest = Math.min(nearest, far);
        const input = pilot(s);
        return isOut ? { ...momentum.idle(), ...hands } : input;
      }).aside;
    };
    // Hands off, the nose may point anywhere, and nothing burns.
    expect(out({}).seconds).toBe(0);
    expect(out({ yaw: 1, thrust: true }).most).toBeGreaterThan(30);
  });
});

describe('two flights', () => {
  const shape = { side: 170, height: 60, speed: 400, swept: 220 };

  it('are one route when they pass the star much alike, also across the back of it', () => {
    expect(isSameRoute(shape, { ...shape, side: -175, height: 80, speed: 350 })).toBe(true);
  });

  it.each([{ side: 90 }, { height: 250 }, { speed: 200 }, { swept: 580 }])(
    'are two routes when they differ in %o',
    (other) => {
      expect(isSameRoute(shape, { ...shape, ...other })).toBe(false);
    },
  );
});
