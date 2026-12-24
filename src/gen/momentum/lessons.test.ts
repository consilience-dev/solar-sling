import { describe, expect, it } from 'vitest';
import { lessons, momentum } from '@/sim';
import { HANDS, type LessonFlight, makeLessons } from './lessons';
import { makeLighthouse } from './lighthouse';

const SHIP = { ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100 };
const LESSONS = makeLessons();
const FLIGHTS = LESSONS.flatMap(({ id, flights, isByTries }) =>
  flights.map((flight, i) => ({ name: `${id} ${i + 1}`, flight, isByTries })),
);
const find = (name: string): LessonFlight => FLIGHTS.find((f) => f.name === name)!.flight;

const fly = (task: LessonFlight, pilot: momentum.Pilot) => lessons.flyTask(task, pilot, SHIP);

/** Forty beginners: each half a second late, and up to 0.15 s early or late with what they see coming. */
function firstTimers(task: LessonFlight, speed: number): lessons.Verdict[] {
  return Array.from({ length: 40 }, (_, i) => {
    const off = (by: number) => 0.15 * ((((i + 0.37) * by) % 1) * 2 - 1);
    const hand = { speed, late: 0.5 + off(0.618), timing: [off(0.414), off(0.732), off(0.236)] };
    return fly(task, lessons.lessonPilot(task, hand)).verdict;
  });
}

describe('the lessons', () => {
  it('are nine, each with twelve words at most', () => {
    expect(LESSONS.map(({ id }) => id)).toEqual([
      'stop',
      'drift',
      'sling',
      'weave',
      'dodge',
      'stall',
      'glide',
      'river',
      'light',
    ]);
    for (const { flight } of FLIGHTS) {
      const hands = [...flight.words.matchAll(/\{(\w+)\}/g)].map(([, hand]) => hand);
      for (const hand of hands) expect(HANDS).toContain(hand);
      expect(flight.words.match(/[\w']+(?![^{]*\})/g)!.length).toBeLessThanOrEqual(12);
    }
    expect(LESSONS.filter((l) => l.hasPushMark).map((l) => l.id)).toEqual(['drift']);
  });

  it('are the same every time, and none can wreck a ship', () => {
    expect(makeLessons()).toEqual(LESSONS);
    for (const { flight } of FLIGHTS) expect(flight.leg.isSafe).toBe(true);
  });

  it.each(FLIGHTS)('$name is shown in 30 s at most, without a hit', ({ flight }) => {
    const { verdict, race } = fly(flight, lessons.lessonPilot(flight));
    expect(verdict).toBe('passed');
    expect(race.hits).toBe(0);
    expect(race.seconds).toBeLessThan(30);
  });

  it.each(FLIGHTS)('$name is passed by a first-timer 9 times of 10', ({ flight }) => {
    for (const speed of [160, 200, 260]) {
      const passed = firstTimers(flight, speed).filter((v) => v === 'passed').length;
      expect(passed, `at ${speed} cu/s`).toBeGreaterThanOrEqual(36);
    }
  });

  it.each(FLIGHTS)(
    '$name is not passed with hands off, and has a hint for how it fails',
    ({ flight }) => {
      const { verdict } = fly(flight, momentum.handsOffPilot());
      expect(verdict).not.toBe('passed');
      expect(flight.hints).toHaveProperty(verdict);
    },
  );

  it.each(['drift 1', 'sling 1', 'sling 2', 'weave 1', 'dodge 1', 'dodge 2', 'stall 1', 'river 1'])(
    '%s is missed by a pilot who only points at the gate and pushes',
    (name) => {
      expect(fly(find(name), momentum.firstTimer()).verdict).not.toBe('passed');
    },
  );

  it('ask for their move, also of a pilot who gets there without it', () => {
    const { verdict } = fly(find('sling 1'), momentum.pushingPilot());
    expect(verdict).toBe('move');
  });

  it.each(FLIGHTS.filter((f) => !f.isByTries))(
    '$name has times in order for its marks',
    ({ flight }) => {
      const { good, best } = lessons.markTimes(flight, SHIP);
      expect(good).toBeLessThan(flight.limit);
      expect(best).toBeLessThan(good);
      const shown = fly(flight, lessons.lessonPilot(flight)).race.seconds;
      expect(best).toBeLessThanOrEqual(shown + 0.01);
    },
  );

  it('take the star and its pull from the Lighthouse, and shine with a light of their own', () => {
    const { leg } = find('light 1');
    const map = makeLighthouse();
    // The race's light is set for a quick pass and a crossing after it. A first loop needs its own.
    expect(leg.gates[0]!.light!.at).toBe(map.gates[0]!.light!.at);
    expect(leg.gates[0]!.light!.rate).toBeGreaterThan(map.gates[0]!.light!.rate);
    expect(leg.rocks[0]!.radius).toBe(map.rocks[map.landmark.rock]!.radius);
    expect(leg.pulls![0]!.pull).toBe(map.pulls![0]!.pull);
    expect(leg.destination.isShut).toBe(true);
  });
});
