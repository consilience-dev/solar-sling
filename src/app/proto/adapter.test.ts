import { describe, expect, it } from 'vitest';
import { ghosts, momentum } from '@/sim';
import { noHands } from '../controls/input';
import {
  buildCourse,
  CORNER_AT,
  chooseCourse,
  courseFor,
  courseOf,
  FLANK_AT,
  FREE_FLIGHT,
  GLIDE_AT,
  gasRound,
  HAIRPIN_AT,
  isPastEdge,
  keepFresh,
  ringsOf,
  ringWorth,
  slingOffer,
} from './adapter';

describe('courses', () => {
  it('come as three maps with mist, the first two with the same rings, the belts, and then new ring maps, and only the first has mist for a free ship', () => {
    const courses = [1, 2, 3, 4, 5, 6].map((n) => courseFor(n, 1));
    expect(courses.map((leg) => leg.gates.filter((g) => !g.isBonus).length)).toEqual([
      6, 6, 6, 3, 6, 6,
    ]);
    const mist = (hasKeel: boolean) =>
      [1, 2, 3, 4, 5, 6].filter((n) => courseFor(n, 1, hasKeel).mist?.length);
    expect(mist(true)).toEqual([1, 2, 3]);
    expect(mist(false)).toEqual([1]);
    expect(courses[0]!.gates.slice(0, 6)).toEqual(courses[1]!.gates);
    expect(courses[4]!.gates[0]).not.toEqual(courses[5]!.gates[0]);
  });

  it('have the corner round a star, the hulls to glide on and the giant planet among them, and go on after them', () => {
    expect(courseFor(GLIDE_AT, 1).surfaces?.length).toBeGreaterThan(0);
    expect(courseFor(CORNER_AT, 1).pulls?.length).toBeGreaterThan(0);
    expect(courseFor(FLANK_AT, 1)).toMatchObject({ landmark: { look: 'giant', isDown: true } });
    expect(courseFor(HAIRPIN_AT + 1, 1).gates[0]).not.toEqual(courseFor(CORNER_AT - 1, 1).gates[0]);
  });

  it('give about the same speed in all, however many rings they have', () => {
    for (const number of [2, 4]) {
      const leg = courseFor(number, 1);
      const sum = ringWorth(leg) * leg.gates.length;
      expect(sum).toBeGreaterThanOrEqual(0.45 - 1e-9);
      expect(sum).toBeLessThan(0.5);
    }
  });

  it('count extra rings apart from those they ask for', () => {
    const leg = courseFor(4, 1);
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

describe('a recorded flight', () => {
  it('can be flown again from its code alone, on the course that the code names', () => {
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
    const again = courseOf(read.run)!;
    expect(ghosts.isProven(read.run, again)).toBe(true);
  });

  it('turns by less than a right angle on course 3, and by more on course 5', () => {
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
    expect(sharpest(3)).toBeGreaterThan(0);
    expect(sharpest(5)).toBeLessThan(0);
    expect(sharpest(HAIRPIN_AT)).toBeLessThan(0);
  });

  it('has a tighter par for a ship with a keel, and thinner mist on the first three, with the same rings', () => {
    for (const number of [1, 2, 3, CORNER_AT, GLIDE_AT, FLANK_AT]) {
      const [free, keel] = [courseFor(number, 1), courseFor(number, 1, true)];
      expect(keel.par, `${number}`).toBeLessThan(free.par!);
      expect(keel.gates.map(({ x }) => x)).toEqual(free.gates.map(({ x }) => x));
    }
    const drags = (hasKeel: boolean) =>
      [1, 2, 3].map((number) => courseFor(number, 1, hasKeel).mist?.[0]?.drag);
    expect(drags(true)).toEqual([0.45, 0.36, 0.33]);
    expect(drags(false)).toEqual([0.8, undefined, undefined]);
    expect(chooseCourse(1, 1).options).not.toHaveProperty('hasKeel');
  });

  it('is refused when it asks for a course that this page would not build', () => {
    const RINGS = [
      ['density', 1],
      ['isGentle', false],
    ];
    const run = (over: object) =>
      ({
        course: { ...chooseCourse(5, 1), options: RINGS, stamp: 0, ...over },
      }) as never;
    expect(courseOf(run({}))?.gates).toHaveLength(6);
    for (const over of [
      { kind: 'maze' },
      { kind: 'constructor' },
      { version: 99 },
      { id: '0' },
      { id: '-3' },
      { id: '1.5' },
      { id: 'corner' },
      { kind: 'ladder', id: '4' },
      // Courses 2 and 3 before they had mist.
      { id: '1', options: [RINGS[0], ['isGentle', true]] },
      { id: '2', options: [...RINGS, ['hasHairpin', false]] },
      { options: [] },
      { options: [['density', 10000], RINGS[1]] },
      { options: [['density', 0.1], RINGS[1]] },
      { options: [['density', Number.NaN], RINGS[1]] },
      { options: [['density', '1'], RINGS[1]] },
    ]) {
      expect(courseOf(run(over)), JSON.stringify(over)).toBeNull();
    }
  });
});
