import { describe, expect, it } from 'vitest';
import { CROSSING_TUNING, planCrossing, secondsAboard } from '../../crossing/index';
import {
  awaitedSystem,
  createRun,
  enterSystem,
  galaxyClock,
  isOpening,
  isOver,
  problemOf,
  type RunPlan,
  restartSection,
  type StarRun,
  sectionOf,
  shipClock,
  stepRun,
} from './index';

const DT = 1 / 120;
const FIRST: RunPlan = {
  id: 'first-run',
  version: 1,
  sections: [
    { type: 'system', map: 'lighthouse', version: 1 },
    { type: 'crossing', lightYears: 4.2, to: 'The Pair' },
  ],
};
const LONGER: RunPlan = {
  id: 'two-systems',
  version: 1,
  sections: [
    ...FIRST.sections,
    { type: 'system', map: 'pair', version: 3 },
    { type: 'crossing', lightYears: 1_000, to: 'The Diner' },
  ],
};

/** A flight through a system that is over after so many steps, with so much charge. */
function fly(run: StarRun, steps: number, charge: number): void {
  const flight = { seconds: 0, charge: 0, outcome: null as string | null };
  enterSystem(run, flight);
  for (let i = 1; i <= steps; i++) {
    flight.seconds = i * DT;
    flight.charge = (charge * i) / steps;
    if (i === steps) flight.outcome = 'arrived';
    expect(stepRun(run, DT)).toBe(i === steps);
  }
}

function cross(run: StarRun): void {
  for (let i = 0; !stepRun(run, DT); i++) if (i > 1e5) throw new Error('never arrives');
}

describe('a run', () => {
  it.each([1, 1.7, 4, 40])(
    'adds up both clocks to a hundredth of a second, at charge %d',
    (charge) => {
      const run = createRun(FIRST);
      fly(run, 4_321, charge);
      cross(run);
      const flown = 4_321 * DT;
      expect(isOver(run)).toBe(true);
      expect(Math.abs(shipClock(run) - flown - secondsAboard(4.2, charge))).toBeLessThan(0.01);
      const { years, seconds } = galaxyClock(run);
      expect(years).toBe(4.2);
      expect(Math.abs(seconds - flown - 2 * CROSSING_TUNING.k)).toBeLessThan(0.01);
    },
  );

  it('sets out with the charge held at the gate, at level 0 and with no moment lost', () => {
    const run = createRun(FIRST);
    fly(run, 600, 2.5);
    expect(run.crossing).toEqual(planCrossing(4.2, 2.5));
    expect(run.moment).toMatchObject({ part: 'burn', level: 0, yearsOutside: 0 });
    expect(shipClock(run)).toBe(600 * DT);
    stepRun(run, DT);
    expect(shipClock(run)).toBeCloseTo(601 * DT, 12);
  });

  it('runs both clocks forward without a jump at any join', () => {
    const run = createRun(LONGER);
    fly(run, 100, 1);
    let ship = shipClock(run);
    let years = galaxyClock(run).years;
    for (let i = 0; !isOver(run) && i < 1e5; i++) {
      if (sectionOf(run)?.type === 'system') fly(run, 100, 3);
      else stepRun(run, DT);
      const step = shipClock(run) - ship;
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThanOrEqual(100 * DT + 1e-9);
      expect(galaxyClock(run).years).toBeGreaterThanOrEqual(years - 1e-6);
      ship = shipClock(run);
      years = galaxyClock(run).years;
    }
    expect(run.results.map((r) => r.type)).toEqual(['system', 'crossing', 'system', 'crossing']);
    expect(galaxyClock(run).years).toBeCloseTo(1004.2, 9);
  });

  it('asks for the next system as the crossing starts, and waits for it with the clocks still', () => {
    const run = createRun(LONGER);
    expect(awaitedSystem(run)).toMatchObject({ map: 'lighthouse' });
    fly(run, 10, 1);
    expect(awaitedSystem(run)).toMatchObject({ map: 'pair', version: 3 });
    expect(() => enterSystem(run, { seconds: 0, charge: 0, outcome: null })).toThrow();
    cross(run);
    const there = shipClock(run);
    for (let i = 0; i < 100; i++) expect(stepRun(run, DT)).toBe(false);
    expect(shipClock(run)).toBe(there);
    fly(run, 10, 1);
    expect(awaitedSystem(run)).toBeNull();
  });

  it('flies the section again from its start, as practice', () => {
    const run = createRun(FIRST);
    fly(run, 50, 1);
    const atGate = shipClock(run);
    for (let i = 0; i < 300; i++) stepRun(run, DT);
    expect(run.isPractice).toBe(false);
    restartSection(run);
    expect(run.isPractice).toBe(true);
    expect(shipClock(run)).toBe(atGate);
    expect(run.moment.level).toBe(0);
    cross(run);
    expect(isOver(run)).toBe(true);
  });

  it('restarts a system by waiting for a new flight', () => {
    const run = createRun(FIRST);
    enterSystem(run, { seconds: 12, charge: 0.4, outcome: null });
    restartSection(run);
    expect(shipClock(run)).toBe(0);
    expect(awaitedSystem(run)).toMatchObject({ map: 'lighthouse' });
  });

  it('keeps nothing between two pilots of one run, or in the plan', () => {
    const plan = JSON.parse(JSON.stringify(LONGER)) as RunPlan;
    const [one, two] = [createRun(plan), createRun(plan)];
    fly(one, 100, 1);
    cross(one);
    expect(shipClock(two)).toBe(0);
    expect(two.results).toEqual([]);
    expect(plan).toEqual(LONGER);
  });

  it('refuses a list that cannot be flown', () => {
    const [system, crossing] = FIRST.sections as [RunPlan['sections'][0], RunPlan['sections'][0]];
    const of = (...sections: RunPlan['sections']) => problemOf({ ...FIRST, sections });
    expect(of(system, crossing)).toBeNull();
    expect(of()).not.toBeNull();
    expect(of(crossing)).not.toBeNull();
    expect(of(system, crossing, crossing)).not.toBeNull();
    expect(of(system, { type: 'crossing', lightYears: 0, to: '' })).not.toBeNull();
    expect(() => createRun({ ...FIRST, sections: [] })).toThrow(RangeError);
  });
});

it('counts what going back has cost, on both clocks and in the result', () => {
  const run = createRun(FIRST);
  const flight = { seconds: 10, penalty: 3, charge: 1, outcome: null as string | null };
  enterSystem(run, flight);
  expect(shipClock(run)).toBe(13);
  expect(galaxyClock(run).seconds).toBe(13);
  flight.outcome = 'arrived';
  stepRun(run, DT);
  expect(run.results[0]!.seconds).toBe(13);
  expect(shipClock(run)).toBe(13);
});

describe('an opening', () => {
  const OPENED: RunPlan = { ...FIRST, opening: { lightYears: 4.2, charge: 1, seconds: 3 } };

  it('comes before the first system and leaves both clocks at 0', () => {
    const run = createRun(OPENED);
    expect(run.moment.part).toBe('brake');
    expect(run.moment.secondsLeft).toBeCloseTo(3, 12);
    expect(awaitedSystem(run)).toMatchObject({ map: 'lighthouse' });
    expect(() => enterSystem(run, { seconds: 0, charge: 0, outcome: null })).toThrow();
    let steps = 0;
    for (; isOpening(run); steps++) {
      expect(shipClock(run)).toBe(0);
      expect(galaxyClock(run)).toEqual({ years: 0, seconds: 0 });
      stepRun(run, DT);
    }
    expect(Math.abs(steps * DT - 3)).toBeLessThan(2 * DT);
    expect(run.results).toEqual([]);
    fly(run, 600, 1);
    cross(run);
    expect(isOver(run)).toBe(true);
    expect(shipClock(run)).toBeCloseTo(600 * DT + secondsAboard(4.2, 1), 9);
  });

  it('runs both clocks through the turn after a crossing, but not after the last one', () => {
    const run = createRun({ ...LONGER, turnIn: 0.9 });
    fly(run, 100, 1);
    const before = shipClock(run);
    cross(run);
    expect(shipClock(run) - before).toBeCloseTo(secondsAboard(4.2, 1) + 0.9, 9);
    expect(galaxyClock(run).seconds).toBeCloseTo(before + 2 * CROSSING_TUNING.k + 0.9, 3);
    fly(run, 100, 2);
    cross(run);
    expect(run.results[3]!.seconds).toBe(secondsAboard(1_000, 2));
  });

  it('is refused without a distance, a charge or a time', () => {
    for (const wrong of [{ lightYears: 0 }, { charge: 0 }, { seconds: 0 }])
      expect(problemOf({ ...OPENED, opening: { ...OPENED.opening!, ...wrong } })).not.toBeNull();
  });
});
