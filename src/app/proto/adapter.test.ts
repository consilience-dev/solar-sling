import { describe, expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { ghosts, map, momentum } from '@/sim';
import { noHands } from '../controls/input';
import {
  gasRound,
  isHeldByGas,
  isPastEdge,
  isTooFast,
  keepFresh,
  lightShareOf,
  ringsOf,
  ringWorth,
  roomOf,
  sideOfGate,
  slingOffer,
  swingsToward,
} from './adapter';
import {
  BELTS_AT,
  buildCourse,
  CORNER_AT,
  chooseCourse,
  courseBefore,
  courseFor,
  courseOf,
  courseTitle,
  FLANK_AT,
  FREE_FLIGHT,
  GLIDE_AT,
  HAIRPIN_AT,
  LADDER,
  LIGHTHOUSE,
  LIGHTHOUSE_AT,
  nextCourse,
  PAIR_AT,
} from './courses';
import { defaultTuning } from './ghost-race';

await fetchAllMaps();

describe('courses', () => {
  it('come as a map full of mist, a straight, the same map without mist, a full one, the belts, and then ring maps', () => {
    const courses = [1, 2, 3, 4, 5, 6, 7].map((n) => courseFor(n, 1));
    expect(courses.map((leg) => leg.gates.filter((g) => !g.isBonus).length)).toEqual([
      6, 6, 6, 6, 3, 6, 6,
    ]);
    expect(courses.map((leg) => leg.mist?.[0]?.drag)).toEqual([
      0.8,
      ...Array.from({ length: 6 }, () => undefined),
    ]);
    expect(courses[0]!.gates.slice(0, 6)).toEqual(courses[2]!.gates);
    expect(courses[5]!.gates[0]).not.toEqual(courses[6]!.gates[0]);
  });

  it('have the corner round a star, the hulls to glide on and the giant planet among them, and go on after them', () => {
    expect(courseFor(GLIDE_AT, 1).surfaces?.length).toBeGreaterThan(0);
    expect(courseFor(CORNER_AT, 1).pulls?.length).toBeGreaterThan(0);
    expect(courseFor(FLANK_AT, 1)).toMatchObject({ landmark: { look: 'giant', isDown: true } });
    expect(courseFor(HAIRPIN_AT + 1, 1).gates[0]).not.toEqual(courseFor(CORNER_AT - 1, 1).gates[0]);
  });

  it('give about the same speed in all, however many rings they have', () => {
    for (const number of [2, BELTS_AT]) {
      const leg = courseFor(number, 1);
      const sum = ringWorth(leg) * leg.gates.length;
      expect(sum).toBeGreaterThanOrEqual(0.45 - 1e-9);
      expect(sum).toBeLessThan(0.5);
    }
  });

  it('give the ship boosts, but none in a system, where the ghosts have none either', () => {
    const chargesOf = (number: number) => {
      const leg = courseFor(number, 1);
      return momentum.createFlight(leg, 0.8, defaultTuning(leg, {})).boostCharges;
    };
    expect([1, LIGHTHOUSE_AT, 1].map(chargesOf)).toEqual([3, 0, 3]);
  });

  it('begin with the star, and then go on by number', () => {
    const leg = courseFor(LIGHTHOUSE_AT, 1.5);
    expect(ghosts.isSystem(leg)).toBe(true);
    expect(chooseCourse(LIGHTHOUSE_AT, 1.5)).toEqual(LIGHTHOUSE);
    const walk = [LIGHTHOUSE_AT];
    while (walk.length < 5) walk.push(nextCourse(walk.at(-1)!));
    expect(walk.map(courseTitle)).toEqual([
      'The Lighthouse',
      'The Pair',
      'Course 1',
      'Course 2',
      'Course 3',
    ]);
    expect(nextCourse(FREE_FLIGHT)).toBe(1);
  });

  it('lead back the way they came, and from free flight to the race', () => {
    const walk = [LIGHTHOUSE_AT];
    while (walk.length < 5) walk.push(nextCourse(walk.at(-1)!));
    const back = [walk.at(-1)!];
    while (back.length < 5) back.push(courseBefore(back.at(-1)!)!);
    expect(back.reverse()).toEqual(walk);
    expect(courseBefore(LIGHTHOUSE_AT)).toBeNull();
    expect(courseBefore(FREE_FLIGHT)).toBe(LIGHTHOUSE_AT);
  });

  it('count extra rings apart from those they ask for', () => {
    const leg = courseFor(BELTS_AT, 1);
    leg.gates[1] = { ...leg.gates[1]!, isBonus: true };
    const s = momentum.createFlight(leg, 0.8);
    s.gateTaken[1] = 1;
    s.gateTaken[2] = 1;
    expect(ringsOf(s)).toEqual({ gates: 1, gatesOf: 2, bonus: 1 });
  });

  it('tell a stream and ring dust from mist', () => {
    const inGas = (number: number) => {
      const leg = courseFor(number, 1);
      const pilot = momentum.carefulPilot();
      const s = momentum.createFlight(leg, 0.8);
      while (s.outcome === null && s.mist === 0) momentum.stepFlight(s, pilot(s), 1 / 120);
      return gasRound(s);
    };
    expect(inGas(1)).toBe('mist');
    expect(inGas(FLANK_AT)).toBe('dust');
    expect(inGas(CORNER_AT)).toBe('stream');
  });

  it('hold a ship whose nose is a little out of the stream, and not one along it or across it', () => {
    const s = momentum.createFlight(courseFor(LIGHTHOUSE_AT, 1), 0.8);
    // The ship begins in clear space, and the road of gas a little ahead of it.
    Object.assign(s, s.leg.mist![0]!.tube!.line[1]);
    momentum.stepFlight(s, momentum.idle(), 1 / 120);
    const { flow } = map.gasAt(s.leg.mist!, s)!;
    const speed = Math.hypot(...flow);
    const along = flow.map((v) => v / speed);
    const size = Math.hypot(along[0]!, along[2]!);
    const aside = [along[2]! / size, 0, -along[0]! / size];
    const isHeldAt = (degrees: number): boolean => {
      const angle = (degrees * Math.PI) / 180;
      s.nose = [0, 1, 2].map(
        (i) => along[i]! * Math.cos(angle) + aside[i]! * Math.sin(angle),
      ) as momentum.Flight['nose'];
      return isHeldByGas(s);
    };
    expect([0, 5, 20, 45, 80].map(isHeldAt)).toEqual([false, false, true, true, false]);
    // On a line it is the line that holds it.
    s.sling = { ...({} as NonNullable<typeof s.sling>) };
    expect(isHeldAt(20)).toBe(false);
    s.sling = null;
    // With the gate open the gas brings the ship home, and nobody is to be told to leave it.
    s.charge = 1;
    expect([20, 45].map(isHeldAt)).toEqual([false, false]);
  });

  it('have edges, by their bounds or round their axis', () => {
    for (const number of [2, 4]) {
      const s = momentum.createFlight(courseFor(number, 1), 0.8);
      expect(isPastEdge(s)).toBe(false);
      s.x = 5000;
      expect(isPastEdge(s)).toBe(true);
      s.x = 0;
      s.z = -5000;
      expect(isPastEdge(s)).toBe(true);
    }
  });
});

describe('free flight', () => {
  it('has rocks and nothing to win, and never ends, however long and hard one flies', () => {
    const leg = courseFor(FREE_FLIGHT, 1);
    expect(leg.rocks.length).toBeGreaterThan(100);
    expect([leg.gates, leg.wisps, leg.orbs]).toEqual([[], [], []]);
    const tuning = { ...momentum.FLIGHT_TUNING };
    const s = momentum.createFlight(leg, 0.8, tuning);
    const hands = { ...noHands(), thrust: true, pitch: 0.2, yaw: 0.1 };
    for (let i = 0; i < 200 * 120; i++) {
      momentum.stepFlight(s, hands, 1 / 120);
      keepFresh(s);
    }
    expect(s.outcome).toBeNull();
    expect(s.hits).toBeGreaterThan(0);
    expect(s.fuel).toBe(tuning.maxFuel);
    expect(s.w).toBe(0.8);
    expect(s.boostCharges).toBeGreaterThan(0);
  });
});

describe('the offer of the sling', () => {
  const at = (speed: number, fuel = 100, tuning: Partial<momentum.FlightTuning> = {}) => {
    const s = momentum.createFlight(courseFor(FREE_FLIGHT, 1), 0.8, {
      ...momentum.FLIGHT_TUNING,
      ...tuning,
    });
    [s.vx, s.vy, s.vz] = [s.gas[0], s.gas[1], s.gas[2] - speed];
    s.fuel = fuel;
    return slingOffer(s);
  };

  it('comes at a speed at which the line does not part, and tells when it takes speed', () => {
    const offers = [20, 100, 340, 355, 550, 580].map((speed) => at(speed));
    expect(offers).toEqual([null, 'holds', 'holds', 'pays', 'pays', null]);
    expect(at(340, 0)).toBe(null);
    expect(at(340, 100, { slingPull: 500 })).toBe('pays');
    expect(at(100, 100, { slingPull: 0 })).toBe(null);
  });
});

describe('the share of light speed', () => {
  it('is the speed of the ship itself in a system, and what the rings have won on a course of rings', () => {
    const at = (number: number, vx: number, w: number) =>
      lightShareOf(
        Object.assign(momentum.createFlight(courseFor(number, 1), 0.8), { vx, vy: 0, vz: 0, w }),
      );
    // 600 cu/s are 15,000 km/s. A hit lowers `w`, which is of no account there.
    expect(at(LIGHTHOUSE_AT, 600, 0.8)).toBeCloseTo(0.05, 3);
    expect(at(LIGHTHOUSE_AT, 600, 0.7)).toBe(at(LIGHTHOUSE_AT, 600, 0.8));
    expect(at(BELTS_AT, 600, 0.8)).toBeCloseTo(0.664, 3);
  });
});

describe('a ship that cannot make the turn', () => {
  it('is told at the gate that it is too fast only when it is', () => {
    const s = momentum.createFlight(courseFor(LIGHTHOUSE_AT, 1), 0.8);
    const at = (speed: number, approach: string | null, isGate: boolean) =>
      isTooFast(Object.assign(s, { vx: speed, vy: 0, vz: 0 }), approach, isGate);
    expect([175, 290, 310].map((speed) => at(speed, 'fast', true))).toEqual([false, false, true]);
    expect([at(175, 'fast', false), at(500, null, true)]).toEqual([true, false]);
  });
});

describe('the line of the sling', () => {
  it('is known to go toward a place or away from it before it is thrown', () => {
    for (const way of [1, -1]) {
      const s = momentum.createFlight(courseFor(FREE_FLIGHT, 1), 0.8);
      // It flies straight on, and leans the nose to one side. The place is on the right.
      Object.assign(s, { vx: s.gas[0], vy: s.gas[1], vz: s.gas[2] + 300 });
      Object.assign(s, { nose: [way * Math.SQRT1_2, 0, Math.SQRT1_2] });
      const place = { x: s.x + 500, y: s.y, z: s.z + 500 };
      expect(swingsToward(s, noHands(), place)).toBe(way > 0);
      momentum.stepFlight(s, { ...noHands(), sling: true }, 1 / 120);
      expect(Math.sign(s.sling!.x - s.x)).toBe(way);
    }
  });
});

describe('the room round the ship', () => {
  it('is to the nearest skin, where the thing is now', () => {
    const s = momentum.createFlight(courseFor(PAIR_AT, 1), 0.8);
    const rock = s.leg.rocks[0]!;
    s.t = 4;
    const [x, y, z] = momentum.rockAt(rock, 4, [0, 0, 0]);
    Object.assign(s, { x, y: y + rock.radius + 60, z });
    expect(roomOf(s)).toBeCloseTo(60, 6);
    Object.assign(s, { x, y, z });
    expect(roomOf(s)).toBeCloseTo(-rock.radius, 6);
  });
});

describe('the side of the last gate', () => {
  it('is the hand on which a pilot has it who has just begun', () => {
    for (const number of [LIGHTHOUSE_AT, PAIR_AT]) {
      const leg = courseFor(number, 1);
      const s = momentum.createFlight(leg, 0.8);
      const to = leg.destination;
      const [x, y, z] = s.right;
      const right = x * (to.x - s.x) + y * (to.y - s.y) + z * (to.z - s.z);
      expect(sideOfGate(leg)).toBe(right < 0 ? 'left' : 'right');
      expect(sideOfGate({ destination: { ...to, x: -to.x } })).toBe(right < 0 ? 'right' : 'left');
    }
  });
});

describe('a recorded flight', () => {
  it('can be flown again from its code alone, on the course that the code names', async () => {
    const choice = chooseCourse(2, 1.25);
    const flight = momentum.createFlight(buildCourse(choice), 0.8);
    const recorder = new ghosts.FlightRecorder(flight, choice);
    const pilot = momentum.carefulPilot();
    while (flight.outcome === null) {
      const input = ghosts.roundInput(pilot(flight), flight.tuning);
      momentum.stepFlight(flight, input, 1 / 120);
      recorder.step(input);
    }
    const run = recorder.finish({ name: 'Test', rung: 'player', when: 0 });
    const read = ghosts.readRunCode(ghosts.writeRunCode(run!)!);
    if (!read.ok) throw new Error('The code could not be read.');
    const again = (await courseOf(read.run))!;
    expect(ghosts.isProven(read.run, again)).toBe(true);
  });

  it('turns by less than a right angle on the second of the ladder, and by more on the first of the ring maps', () => {
    const sharpest = (number: number): number => {
      const stops = [{ x: 0, y: 0, z: 0 }, ...buildCourse(chooseCourse(number, 1)).gates];
      const ways = stops.slice(1).map((to, i) => {
        const way = [to.x - stops[i]!.x, to.y - stops[i]!.y, to.z - stops[i]!.z];
        const length = Math.hypot(...way);
        return way.map((v) => v / length);
      });
      return Math.min(
        ...ways.slice(1).map((way, i) => way.reduce((d, v, k) => d + v * ways[i]![k]!, 0)),
      );
    };
    expect(sharpest(LADDER[1]!)).toBeGreaterThan(0);
    expect(sharpest(BELTS_AT + 1)).toBeLessThan(0);
    expect(sharpest(HAIRPIN_AT)).toBeLessThan(0);
  });

  it('is refused when it asks for a course that this page would not build', async () => {
    const RINGS = [
      ['density', 1],
      ['isGentle', false],
    ];
    const run = (over: object) =>
      ({
        course: { ...chooseCourse(BELTS_AT + 1, 1), options: RINGS, stamp: 0, ...over },
      }) as never;
    expect((await courseOf(run({})))?.gates).toHaveLength(6);
    for (const over of [
      { kind: 'maze' },
      { kind: 'constructor' },
      { version: 99 },
      { id: '0' },
      { id: '-3' },
      { id: '1.5' },
      { id: 'corner' },
      { kind: 'ladder', id: '4' },
      // The course of a ship with a keel, and courses 2 and 3 as they were called before.
      { options: [...RINGS, ['hasKeel', true]] },
      { id: '1', options: [RINGS[0], ['isGentle', true]] },
      { id: '2', options: [...RINGS, ['hasHairpin', false]] },
      { options: [] },
      { options: [['density', 10000], RINGS[1]] },
      { options: [['density', 0.1], RINGS[1]] },
      { options: [['density', Number.NaN], RINGS[1]] },
      { options: [['density', '1'], RINGS[1]] },
    ]) {
      expect(await courseOf(run(over)), JSON.stringify(over)).toBeNull();
    }
  });
});
