import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { fly, nameOfSide, type Shape, startAt } from './fly';
import { length } from './maths';
import { makeOneWay } from './one-way';
import { PERFECT, type Plan, routePilot } from './pilot';
import { afterStar, lastOf, watch } from './quiet';
import { describe as describePass } from './report';
import {
  bestOf,
  grid,
  isSameOrMirror,
  isSameRoute,
  isSameTrack,
  mayBecome,
  obviousPlans,
  STEADY,
  secondsOn,
  tryPlan,
  work,
} from './search';
import {
  type Arrival,
  ENTRY_W,
  fromStar,
  type Mark,
  onRing,
  placeOf,
  SHIP,
  type Track,
  withRing,
} from './track';

/** One star and one gate, with nothing in the way. It is our own, so that no change to a real map changes a test here. */
const open: Track = { ...makeOneWay(), surfaces: [] };
const place = placeOf(open);

/** Round the inside of its bend. */
const KNOWN: Plan = {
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
  boosts: [0, 0, 3],
  second: null,
};

describe('a searching pilot', () => {
  it('only does what a pad can, so its flight comes out the same from its hands alone', () => {
    const pilot = routePilot(place, KNOWN);
    const hands: momentum.FlightInput[] = [];
    const flown = fly(place, (s) => {
      const input = pilot(s);
      hands.push({ ...input });
      return input;
    });
    expect(flown).toMatchObject({ arrived: true, hits: 0 });
    for (const { pitch, yaw, roll } of hands)
      for (const stick of [pitch, yaw, roll]) expect(Math.abs(stick)).toBeLessThanOrEqual(1);
    // The rules of the game with no pilot of ours in them.
    const s = momentum.createFlight(open, ENTRY_W, { ...SHIP });
    for (const input of hands) momentum.stepFlight(s, input);
    expect(s.outcome).toBe('arrived');
    expect(s.seconds).toBe(flown.seconds);
    expect(s.charge).toBe(flown.charge);
  });

  it('can make up for too little light with one stall and a moment more, in place of a lap', () => {
    const more = { ...KNOWN, charge: 2 };
    const lap = fly(place, routePilot(place, more));
    const save = fly(place, routePilot(place, { ...more, stays: 'stall' }));
    expect(save).toMatchObject({ arrived: true, stalls: 1, hits: 0 });
    expect(save.charge).toBeGreaterThan(1.9);
    expect(save.seconds).toBeLessThan(lap.seconds);
    expect(save.shape.swept).toBeLessThan(lap.shape.swept - 180);
    // And a pilot who has enough does not stall.
    expect(fly(place, routePilot(place, { ...KNOWN, stays: 'stall' })).stalls).toBe(0);
  });

  it('turns with a dodge when the plan says so, once, and toward the way that it wants', () => {
    const last = (turns: Plan['turns'], skill = PERFECT) => {
      const pilot = routePilot(place, { ...KNOWN, turns }, skill);
      let seen: { dodges: number; toward: number } | null = null;
      let before: number[] = [];
      const flown = fly(place, (s) => {
        const way = [s.vx, s.vy, s.vz];
        // The gate is on the +x side of the star, and the ship comes in along +z.
        if (s.dodges > (seen?.dodges ?? 0)) seen = { dodges: s.dodges, toward: s.vx - before[0]! };
        before = way;
        return pilot(s);
      });
      return { flown, seen: seen as { dodges: number; toward: number } | null };
    };
    expect(last(['engine', 'engine']).seen).toBeNull();
    for (const skill of [PERFECT, STEADY]) {
      const { flown, seen } = last(['engine', 'dodge'], skill);
      expect(seen!.dodges).toBe(1);
      expect(seen!.toward).toBeGreaterThan(50);
      expect(flown.arrived).toBe(true);
    }
  });

  it('stays in the light until it has the charge that it wants', () => {
    const some = fly(place, routePilot(place, KNOWN));
    const more = fly(place, routePilot(place, { ...KNOWN, charge: 4 }));
    expect(more.arrived).toBe(true);
    expect(more.charge).toBeGreaterThan(3.5);
    expect(more.seconds).toBeGreaterThan(some.seconds);
    expect(secondsOn('ship', more) - more.seconds).toBeLessThan(
      secondsOn('ship', some) - some.seconds,
    );
  });

  it('is late when it is steady', () => {
    const first = (skill: typeof PERFECT): number => {
      const pilot = routePilot(place, KNOWN, skill);
      let at = -1;
      fly(
        place,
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
    const [best] = obviousPlans(place)
      .map((plan) => tryPlan(place, plan))
      .filter(({ flights: [f] }) => f!.arrived && f!.hits === 0)
      .sort((a, b) => a.flights[0]!.seconds - b.flights[0]!.seconds);
    expect(nameOfSide(best!.shape.side)).toBe('in front');
  });
});

describe('a stretch with nothing to do', () => {
  it('finds the time in which a pilot only coasts', () => {
    // Straight at the star from the start with hands off, and from then on it spins.
    const { from, to, heights, isBefore } = watch(place, (s) =>
      s.seconds < 8 ? momentum.idle() : { ...momentum.idle(), yaw: 1 },
    ).quiet;
    expect(from).toBeLessThan(0.1);
    expect(to).toBeGreaterThan(1);
    // It ends where the light begins to count, 0.05 a second, which is 1,060 cu from the star's middle, give or take a look.
    expect(heights[0]).toBeGreaterThan(1000);
    expect(Math.abs(heights[1] - 910)).toBeLessThan(40);
    expect(isBefore).toBe(true);
  });

  it('knows a turn for something to do', () => {
    const { quiet: spin } = watch(place, () => ({ ...momentum.idle(), yaw: 1 }));
    expect(spin.to - spin.from).toBeLessThan(1);
  });
});

describe('a map on which a ship may choose where to arrive', () => {
  const disc: Track = {
    ...open,
    arrival: { radius: 400, course: [0, 0, 1], up: [0, 1, 0], own: { right: -0.5, up: 0.25 } },
  };

  it('puts the ship at its mark, and at the start of the map without one', () => {
    const at = (mark: Plan['mark']) => {
      const { x, y, z } = startAt(placeOf(disc), mark);
      return [x, y, z];
    };
    expect(at(null)).toEqual([0, 0, 0]);
    expect(at([-0.5, 0.25])).toEqual([0, 0, 0]);
    // Right of the start is +x for a ship that flies along +z with its roof at +y.
    expect(at([0.5, 0.5])).toEqual([400, 100, 0]);
  });

  it('may be a ring, which the search never leaves', () => {
    const ring = withRing(disc.arrival!, 600, 700);
    const at = (mark: Plan['mark']) => startAt(placeOf({ ...disc, arrival: ring }), mark);
    // The computer's own place stays where it was, and 700 cu is now the edge.
    expect(at([ring.own.right, ring.own.up]).x).toBeCloseTo(0);
    expect(at([1, 0]).x - at([0, 0]).x).toBeCloseTo(700);
    const far = ([right, up]: Mark) => 700 * Math.hypot(right, up);
    expect(far(onRing(ring, [0.1, 0.1]))).toBeCloseTo(600);
    expect(far(onRing(ring, [0, 0]))).toBeCloseTo(600);
    expect(far(onRing(ring, [3, -2]))).toBeCloseTo(700);
    for (const { mark } of grid(placeOf({ ...disc, arrival: ring })))
      expect(far(mark!)).toBeGreaterThan(599.9);
  });

  it("is searched from more than the computer's own place, and never from off the disc", () => {
    const marks = [...grid(placeOf(disc))].map((plan) => plan.mark!);
    expect(new Set(marks.map(String)).size).toBeGreaterThan(5);
    for (const [right, up] of marks) expect(Math.hypot(right, up)).toBeLessThanOrEqual(1);
    expect([...grid(place)].every((plan) => plan.mark === null)).toBe(true);
  });

  it('flies a plan from its own mark', () => {
    const near = tryPlan(placeOf(disc), { ...KNOWN, mark: [0.5, 0.25] }).flights[0]!;
    expect(near.path[0]!.x).toBeGreaterThan(300);
  });
});

describe('the dive', () => {
  it('ends where the ship leaves the bright line, and lasts longer for who stays', () => {
    // Closer than KNOWN, which goes round just outside the bright line.
    const close: Plan = { ...KNOWN, first: [110, 0, -190], last: [147, 0, -163] };
    const plain = watch(place, routePilot(place, close)).dive;
    const soak = watch(place, routePilot(place, { ...close, charge: 4 })).dive;
    const { seconds } = fly(place, routePilot(place, close));
    expect(plain).toBeGreaterThan(2);
    expect(plain).toBeLessThan(seconds);
    expect(soak).toBeGreaterThan(plain + 1);
  });
});

describe('a burn to the side', () => {
  it('counts on the way out only, and a coasting nose does not', () => {
    const out = (hands: Partial<momentum.FlightInput>) => {
      const pilot = routePilot(place, KNOWN);
      let nearest = Number.POSITIVE_INFINITY;
      let isOut = false;
      return watch(place, (s) => {
        // This plan passes outside the bright light.
        const far = length(fromStar(place.stars[0]!, s));
        isOut ||= far > nearest;
        nearest = Math.min(nearest, far);
        const input = pilot(s);
        return isOut ? { ...momentum.idle(), ...hands } : input;
      }).aside;
    };
    // Hands off, the nose may point anywhere, and nothing burns after the look in which it let go.
    expect(out({}).seconds).toBeLessThan(0.1);
    expect(out({ yaw: 1, thrust: true }).most).toBeGreaterThan(30);
  });
});

describe('a burn on the way from one star to the next', () => {
  const at = (name: string, x: number, z: number, bright: number) => ({
    ...place.stars[0]!,
    name,
    bright,
    at: (): [number, number, number] => [x, 0, z],
  });
  /** Flies straight on at 100 cu/s for 20 s, past one star at 5 s and another at 15 s, and burns to the side for 2 s. */
  const passes = (burns: number, bright: [number, number]) => {
    const begin = { ...startAt(place, null), vx: 0, vy: 0, vz: 100 };
    const stars = [at('the first', 200, 500, bright[0]), at('the second', -400, 1500, bright[1])];
    const afters = stars.map((star) => afterStar(star, begin));
    for (let t = 0; t <= 20; t += 0.5) {
      const isBurning = t >= burns && t < burns + 2;
      const now = { seconds: 0.5, lean: isBurning ? 170 : 0, degrees: 30, isBurning };
      for (const after of afters) after.look({ ...begin, z: 100 * t, seconds: t, t }, now);
    }
    const { star, aside } = lastOf(afters);
    return [star.name, aside.seconds];
  };

  it('is no burn after the pass, though the ship came nearer to the first star', () => {
    expect(passes(10, [250, 420])).toEqual(['the second', 0]);
  });

  it('is one behind the last star whose bright light it entered, even if another comes after it', () => {
    expect(passes(18.5, [250, 420])).toEqual(['the second', 1]);
    expect(passes(10, [250, 100])).toEqual(['the first', 2]);
  });
});

describe('a system with two stars', () => {
  /** A second and smaller star, 1,500 cu to the other side, which moves toward the gate at 30 cu/s. */
  const [sun] = open.rocks;
  const small = { ...sun!, x: -1500, radius: 80 };
  const track = { every: 100, places: [0, 0, 0, 0, 0, 3000] };
  const { light } = open.gates[0]!;
  const pair: Track = {
    ...open,
    bounds: { ...open.bounds!, x: [-2500, 2000] },
    rocks: [sun!, { ...small, track }],
    lamps: [
      { x: sun!.x, y: sun!.y, z: sun!.z, light: light!, rock: 0 },
      { x: small.x, y: small.y, z: small.z, track, light: light!, rock: 1 },
    ],
  };
  const two = placeOf(pair);

  it('has two stars to turn round, one of which moves', () => {
    expect(two.stars.map((s) => s.name)).toEqual(['the large star', 'the small star']);
    const [a, b] = [0, 10].map((t) => two.stars[1]!.at(t));
    expect(b![2] - a![2]).toBeCloseTo(300, 0);
    expect(two.stars[0]!.at(10)).toEqual(two.stars[0]!.at(0));
  });

  it('is searched round both', () => {
    const plans = [...grid(two)];
    expect(plans.filter((p) => p.star === 0)).toHaveLength(plans.length / 2);
    expect(new Set(obviousPlans(two).map((p) => p.star))).toEqual(new Set([0, 1]));
  });

  /** Round the small star first, over it, and then round the far side of the large one. */
  const TWICE: Plan = {
    ...KNOWN,
    star: 1,
    first: [-69, 99, -71],
    last: [4, 110, -87],
    speeds: [600, 560, 600],
    charge: 4,
    turns: ['engine', 'engine'],
    boosts: [0, 0, 0],
    second: {
      star: 0,
      first: [21, 0, 209],
      last: [64, 0, 200],
      isLong: false,
      speed: 560,
      turns: ['engine', 'engine'],
    },
  };

  it('has roads that turn round one star and then round the other, in either order', () => {
    const orders = [...grid(two)].filter((p) => p.second).map((p) => [p.star, p.second!.star]);
    expect(new Set(orders.map(String))).toEqual(new Set(['0,1', '1,0']));
    // None of them goes round again for more light, which would hide the quick ones from a search.
    expect([...grid(two)].every((p) => !p.second || p.charge === 0)).toBe(true);
    const twice = tryPlan(two, TWICE);
    expect(twice.flights[0]).toMatchObject({ arrived: true, hits: 0 });
    expect(twice.shape).toMatchObject({ star: 'the large star', other: 'before', isGap: false });
    expect(describePass(twice)).toMatch(/^the large star and close past the other before it, /);
    // It is the second turn that takes it past the large star.
    expect(tryPlan(two, { ...TWICE, second: null }).shape.star).toBe('the small star');
    expect([...grid(place)].some((p) => p.second)).toBe(false);
  });

  it('measures from the nearest part of a star that is no ball', () => {
    const plain = tryPlan(two, KNOWN).shape;
    // The large star, with a ball of the same size beside its middle, toward the way that the ship takes.
    const drawn = [...pair.rocks, { ...sun!, x: sun!.x + 40, of: 0 }];
    const wide = tryPlan(placeOf({ ...pair, rocks: drawn }), KNOWN).shape;
    expect(wide.star).toBe('the large star');
    expect(wide.height).toBeLessThan(plain.height - 5);
    // A rock that is no part of it changes nothing.
    const other = tryPlan(
      placeOf({ ...pair, rocks: [...pair.rocks, { ...sun!, x: 5000 }] }),
      KNOWN,
    );
    expect(other.shape.height).toBe(plain.height);
  });

  it('measures how far a road turns at each star, and names it by the star that it turns round', () => {
    const turns = ({ shape }: { shape: Shape }) => shape.past.map((p) => p.turn);
    // This one goes far out past the small star, comes back, and flies nearly straight past both.
    const twice = tryPlan(two, TWICE);
    for (const turn of turns(twice)) expect(turn).toBeLessThan(10);
    expect(twice.shape.star).toBe('the large star');
    // This one goes round the large star and nowhere near the other.
    const bend = tryPlan(two, KNOWN);
    expect(turns(bend)[0]).toBeGreaterThan(30);
    expect(turns(bend)[1]).toBe(0);
    expect(tryPlan(place, KNOWN).shape.past).toEqual([]);
  });

  it('lets roads that turn once and roads that turn twice each go on to the next round', () => {
    const quick = tryPlan(two, KNOWN);
    const slow = tryPlan(two, TWICE);
    expect(secondsOn('finish', slow.flights[0]!)).toBeGreaterThan(quick.flights[0]!.seconds);
    expect(bestOf([slow, quick], 'finish', 1)).toEqual([quick, slow]);
    // Nor do they take the place of one that turns once.
    const quicker = { ...slow, flights: [{ ...slow.flights[0]!, seconds: 1 }] };
    expect(bestOf([quicker, quick], 'finish', 1)).toEqual([quick, quicker]);
    expect(bestOf([quick], 'finish', 1)).toEqual([quick]);
  });

  it('makes a road round both better without leaving one of them out', () => {
    const [better] = work(two, {
      kind: 'climb',
      plan: TWICE,
      clock: 'finish',
      tries: 60,
      seed: 1,
      who: 'perfect',
      isBound: false,
    });
    expect(better!.shape.other).not.toBe('none');
    const twice = tryPlan(two, TWICE);
    const wide = { ...twice, shape: { ...twice.shape, other: 'none' as const } };
    expect(mayBecome(twice, better!, false)).toBe(true);
    expect(mayBecome(twice, wide, false)).toBe(false);
    // One that was never close to both is free.
    expect(mayBecome(wide, twice, false)).toBe(true);
    expect(mayBecome(tryPlan(two, KNOWN), wide, false)).toBe(true);
    expect(better!.flights[0]!.seconds).toBeLessThan(twice.flights[0]!.seconds);
  });

  it('names a road through the middle of the gap by the gap', () => {
    const plan: Plan = {
      ...KNOWN,
      first: [-785, 0, 0],
      last: [-785, 0, 900],
      speeds: [600, 600, 600],
      charge: 0,
      turns: ['engine', 'engine'],
    };
    const gap = tryPlan(two, plan);
    expect(gap.shape).toMatchObject({ star: 'the large star', isGap: true, side: 0 });
    expect(gap.shape.height).toBeGreaterThan(500);
    expect(describePass(gap)).toMatch(/^through the gap between the stars, \d+ cu from the large/);
    // Near one of them it is a way round that star, though it is between them too.
    const near = tryPlan(two, { ...plan, first: [-250, 0, 0], last: [-250, 0, 900] });
    expect(near.shape).toMatchObject({ star: 'the large star', isGap: false });
    expect(isSameRoute(gap.shape, { ...gap.shape, isGap: false })).toBe(false);
  });

  it('tells a way round one star from the same way round the other', () => {
    const large = tryPlan(two, KNOWN);
    expect(large.shape).toMatchObject({ star: 'the large star', other: 'none' });
    expect(describePass(large)).toMatch(/^the large star, in front/);
    // Past the outer side of the small star, where that is when the ship gets there, and back to the gate.
    const plan: Plan = { ...KNOWN, star: 1, first: [-150, 0, -60], last: [-60, 0, 150], charge: 0 };
    const other = tryPlan(two, { ...plan, turns: ['engine', 'engine'], speeds: [300, 160, 600] });
    expect(other.shape.star).toBe('the small star');
    expect(other.flights[0]!.hits).toBe(0);
    expect(other.shape.height).toBeLessThan(150);
    expect(isSameRoute(large.shape, { ...large.shape, star: 'the small star' })).toBe(false);
  });

  it('has a mirror image only where the way in, both stars and the gate lie in one plane', () => {
    expect(two.hasMirror).toBe(true);
    const lifted = { ...pair, lamps: [pair.lamps![0]!, { ...pair.lamps![1]!, y: 400 }] };
    const high = placeOf({ ...lifted, destination: { ...open.destination, y: 500 } });
    expect(high.hasMirror).toBe(false);
    const shape = { ...tryPlan(two, KNOWN).shape, side: 90 };
    const under = { ...shape, side: -90 };
    expect(isSameOrMirror(shape, under)).toBe(true);
    const [a, b] = [shape, under].map((s) => ({ ...s, hasMirror: false }));
    expect(isSameOrMirror(a!, b!)).toBe(false);
  });
});

describe('two flights', () => {
  const shape = {
    star: '',
    bright: 300,
    other: 'none' as const,
    isGap: false,
    hasMirror: true,
    side: 170,
    height: 60,
    speed: 400,
    swept: 220,
    past: [],
  };

  it('are one route when they pass the star much alike, also across the back of it', () => {
    expect(isSameRoute(shape, { ...shape, side: -175, height: 80, speed: 350 })).toBe(true);
  });

  it.each([{ side: 90 }, { height: 250 }, { speed: 200 }, { swept: 580 }])(
    'are two routes when they differ in %o',
    (other) => {
      expect(isSameRoute(shape, { ...shape, ...other })).toBe(false);
    },
  );

  it('are one road past two stars when they are alike at both, whichever was the nearer', () => {
    const at = (
      large: number,
      small: number,
      side = 0,
      other = 'none' as Shape['other'],
    ): Shape => ({
      ...shape,
      other,
      star: large < small ? 'the large star' : 'the small star',
      past: [
        { name: 'large', turn: 0, height: large, side: 0, bright: 440 },
        { name: 'small', turn: 0, height: small, side, bright: 600 },
      ],
    });
    expect(isSameTrack(at(294, 226, 0, 'before'), at(245, 302))).toBe(true);
    expect(isSameTrack(at(294, 226), at(294, 600))).toBe(false);
    expect(isSameTrack(at(294, 226), at(294, 226, 90))).toBe(false);
    expect(isSameTrack(at(294, 226, 90), at(294, 226, -90))).toBe(true);
    // Far out from a star, a little more or less is all one.
    expect(isSameTrack(at(294, 1300, 90), at(294, 2500, 0))).toBe(true);
  });
});

describe('the sides on which a ship may arrive', () => {
  const ring = { radius: 100, least: 100, course: [0, 0, 1], up: [0, 1, 0] } as const;
  const arrival = {
    ...ring,
    course: [0, 0, 1],
    up: [0, 1, 0],
    own: { right: 0, up: 0 },
  } as Arrival;
  const sideOf = (sides: Arrival['sides'], degrees: number): number => {
    const a = (degrees * Math.PI) / 180;
    const [right, up] = onRing({ ...arrival, sides }, [Math.cos(a), Math.sin(a)]);
    expect(Math.hypot(right, up)).toBeCloseTo(1);
    return (Math.atan2(up, right) * 180) / Math.PI;
  };

  it('are all free unless the map says otherwise', () => {
    expect(sideOf(undefined, -100)).toBeCloseTo(-100);
  });

  it('keep a mark that is on one of them, and turn any other to the nearest end', () => {
    const sides = [[115, 170]] as const;
    expect(sideOf(sides, 140)).toBeCloseTo(140);
    expect(sideOf(sides, 60)).toBeCloseTo(115);
    expect(sideOf(sides, -150)).toBeCloseTo(170);
    // Across the back, and with more than one to choose from.
    expect(sideOf([[150, 200]], -170)).toBeCloseTo(-170);
    expect(
      sideOf(
        [
          [-30, 60],
          [150, 200],
        ],
        100,
      ),
    ).toBeCloseTo(60);
  });
});
