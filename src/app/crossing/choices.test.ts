import { describe, expect, it } from 'vitest';
import { crossing } from '@/sim';
import {
  CHARGES,
  type Choices,
  DISTANCES,
  displayNow,
  displayPlan,
  markFor,
  planOf,
  racersOf,
  resultLine,
  SLIDERS,
} from './choices';

const START: Choices = {
  lightYears: 4,
  charge: 1,
  k: 1 / 3,
  mark: 4,
  isCruise: true,
  look: 'sky',
  ship: 'today',
};
const plan = (change: Partial<Choices> = {}) => planOf(crossing, { ...START, ...change });

describe('the choices before a crossing', () => {
  it('can all be flown, at both ends of every slider', () => {
    for (const lightYears of DISTANCES)
      for (const charge of CHARGES)
        for (const k of [SLIDERS.k.min, SLIDERS.k.max])
          for (const mark of [SLIDERS.mark.min, SLIDERS.mark.max]) {
            const c = plan({ lightYears, charge, k, mark });
            expect(Number.isFinite(c.aboard)).toBe(true);
            if (charge === 'full') expect(c.coast).toBeLessThan(1e-6);
          }
  });

  it('moves the mark with the push, so that the coast at the mark keeps its length', () => {
    const { k: usual, mark } = START;
    for (const [k, wanted] of [
      [0.1, 5.7],
      [0.2, 4.7],
      [0.25, 4.4],
      [usual, 4],
    ] as const) {
      const tied = markFor(k, { k: usual, mark });
      expect(tied).toBeCloseTo(wanted, 1);
      expect(Math.abs(plan({ k, mark: tied }).coast - plan().coast)).toBeLessThan(0.5);
    }
    // Both ends of the push's slider lead to a mark that the other slider can show.
    for (const k of [SLIDERS.k.min, SLIDERS.k.max]) {
      expect(markFor(k, START)).toBeGreaterThan(SLIDERS.mark.min);
      expect(markFor(k, START)).toBeLessThan(SLIDERS.mark.max);
    }
  });

  it('gives the display parts that add up to the whole', () => {
    const c = plan();
    const { burn, coast, brake } = displayPlan(crossing, c).sections;
    expect(burn.seconds + coast.seconds + brake.seconds).toBeCloseTo(c.aboard, 9);
    expect(burn.years + coast.years + brake.years).toBeCloseTo(c.yearsOutside, 6);
  });

  it('marks the last crossing on the ladder only when it can be compared', () => {
    const c = plan();
    expect(displayPlan(crossing, c).ghost).toBeNull();
    expect(displayPlan(crossing, c, { before: plan() }).ghost).toBeNull();
    expect(displayPlan(crossing, c, { before: plan({ lightYears: 30 }) }).ghost).toBeNull();
    expect(displayPlan(crossing, c, { before: plan({ charge: 4 }) }).ghost?.topLevel).toBeCloseTo(
      c.topLevel + 2,
      9,
    );
  });

  it('says that the ship turns only while it does', () => {
    const c = plan();
    const at = (t: number) => displayNow(crossing.crossingAt(c, t), t);
    expect(at(c.aboard / 2 - 1).isTurning).toBe(false);
    expect(at(c.aboard / 2).isTurning).toBe(true);
    expect(at(c.aboard / 2 + 1).isTurning).toBe(false);
  });

  it('tells the display how short a coast is shown, and only then', () => {
    const c = plan();
    const { coastShown } = displayPlan(crossing, c, { showing: crossing.showingOf(c) });
    expect(coastShown).toBe(2);
    const real = crossing.showingOf(c, Number.POSITIVE_INFINITY);
    expect(displayPlan(crossing, c, { showing: real }).coastShown).toBeUndefined();
  });

  it('puts the pilot among ships with other charges, on both clocks', () => {
    const racers = racersOf(crossing, plan());
    expect(racers.map(({ name }) => name)).toEqual(['You', 'Charge 2', 'Charge 4']);
    const [you, two, four] = racers;
    // Leaving at the mark wins the gate, and staying for a second one wins the ship's clock.
    expect(you!.gate).toBeLessThan(two!.gate);
    expect(two!.arrival).toBeLessThan(you!.arrival - 2);
    expect(four!.gate).toBeGreaterThan(two!.gate);
    expect(racersOf(crossing, plan({ charge: 'full' }))).toHaveLength(4);
  });

  it('puts all seven numbers on the line to copy', () => {
    expect(resultLine(plan(), 1)).toBe(
      '4 light-years · charge 1 · top level 24.5 · 21.3 s aboard · 10.0 s of coast · 4 years outside · k 0.33 s · gate at 4.0 levels short',
    );
    const full = resultLine(plan({ lightYears: 27_000, charge: 'full' }), 'full');
    expect(full).toContain('27,000 light-years · full burn');
  });
});
