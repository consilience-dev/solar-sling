import { describe, expect, it } from 'vitest';
import * as sums from './index';

const { CROSSING_TUNING, crossingAt, SECONDS_PER_YEAR } = sums;
/** The planner's tables were made for the softer push that the drive had first, and are held to it. */
const FIRST: sums.Drive = { k: 1 / 3, mark: 4 };
const chargeFor = (short: number, mark = FIRST.mark) => sums.chargeFor(short, mark);
const levelsShort = (charge: number, mark = FIRST.mark) => sums.levelsShort(charge, mark);
const planCrossing = (d: number, charge: number, drive = FIRST) =>
  sums.planCrossing(d, charge, drive);
const secondsAboard = (d: number, charge: number, drive = FIRST) =>
  sums.secondsAboard(d, charge, drive);
const savedByNextLevel = (d: number, charge: number) => sums.savedByNextLevel(d, charge, FIRST);
const savedPerCharge = (d: number, charge: number) => sums.savedPerCharge(d, charge, FIRST);

const DISTANCES = [4, 1_000, 9_000, 27_000];
const CHARGES = [1, 2, 4, 8, 16];
const near = (value: number, wanted: number, by = 0.05) =>
  expect(Math.abs(value - wanted), `${value} against ${wanted}`).toBeLessThanOrEqual(by);
const drive = (k: number) => ({ k, mark: 4 });
const short = (lightYears: number, levels: number) => planCrossing(lightYears, chargeFor(levels));

describe("the planner's tables", () => {
  it.each([
    [4, 13.2, 28.5],
    [1_000, 16.8, 36.5],
    [9_000, 18.3, 39.6],
    [27_000, 19.0, 41.2],
  ])('a full burn over %d light-years', (lightYears, aboard, top) => {
    const c = planCrossing(lightYears, 16);
    near(c.aboard, aboard);
    near(c.topLevel, top);
    expect(c.coast).toBe(0);
    expect(c.fullLevel).toBe(c.topLevel);
  });

  it.each([
    [1, 0.2, 0.7],
    [2, 1.1, 2.0],
    [3, 3.3, 4.7],
    [4, 8.2, 10.0],
    [5, 18.4, 20.7],
    [6, 39.2, 42.0],
  ])('%d levels short, at every distance', (levels, extra, coast) => {
    for (const d of DISTANCES) {
      const c = short(d, levels);
      near(c.aboard - secondsAboard(d, 16), extra);
      near(c.coast, coast);
    }
  });

  it.each([
    [1, 21.3, 10.0],
    [2, 16.4, 4.7],
    [4, 14.2, 2.0],
    [8, 13.4, 0.7],
    [16, 13.2, 0],
  ])('charge %d over 4 light-years', (charge, aboard, coast) => {
    const c = planCrossing(4, charge);
    near(c.aboard, aboard);
    near(c.coast, coast);
  });

  it('scale with the push of the drive', () => {
    near(secondsAboard(4, 16, drive(0.25)), 10.0);
    near(secondsAboard(4, 16, drive(0.2)), 8.1);
    for (const k of [0.25, 0.2]) {
      for (const d of DISTANCES) {
        const extra = secondsAboard(d, 1, drive(k)) - secondsAboard(d, 16, drive(k));
        near(extra, (8.2 * k) / FIRST.k);
      }
    }
  });
});

describe('the push of the drive from 24 December on', () => {
  it('takes 16.8 s aboard at the mark over 4 light-years, 8.8 s of it on the screen', () => {
    expect(CROSSING_TUNING).toMatchObject({ k: 0.2, mark: 4.7 });
    const c = sums.planCrossing(4, 1);
    near(c.aboard, 16.8);
    near(sums.showingOf(c).total, 8.8);
    near(sums.secondsAboard(4, 100), 8.15);
    // The planner's rule of thumb for the coast.
    for (const charge of [1, 2, 4])
      near(sums.planCrossing(4, charge).coast, 10.4 / charge - 0.4, 0.15);
  });

  it('watches 0.3 s longer for each doubling of the charge', () => {
    const watched = (charge: number) => sums.showingOf(sums.planCrossing(4, charge)).total;
    near(watched(2) - watched(1), 0.28, 0.01);
  });
});

describe('charge and levels', () => {
  it('each doubling is one level, and never past the full burn', () => {
    CHARGES.forEach((charge, i) => {
      expect(levelsShort(charge)).toBeCloseTo(4 - i, 12);
      expect(chargeFor(4 - i)).toBeCloseTo(charge, 10);
    });
    expect(levelsShort(100)).toBe(0);
    expect(levelsShort(1, 6)).toBe(6);
  });

  it('an empty drive never arrives', () => {
    for (const charge of [0, -1, Number.NaN, 1e-12]) {
      expect(secondsAboard(4, charge)).toBe(Infinity);
      expect(savedByNextLevel(4, charge)).toBe(Infinity);
      expect(savedPerCharge(4, charge)).toBe(Infinity);
      expect(() => planCrossing(4, charge)).toThrow(RangeError);
    }
    expect(() => planCrossing(0, 1)).toThrow(RangeError);
  });

  it('more charge is never slower, and what it saves agrees with the seconds aboard', () => {
    for (let charge = 0.25; charge < 16; charge *= 1.1) {
      const step = charge * 1e-5;
      const slope = (secondsAboard(4, charge - step) - secondsAboard(4, charge + step)) / 2 / step;
      expect(slope).toBeGreaterThan(0);
      if (charge * 1.1 < 16) near(savedPerCharge(4, charge) / slope, 1, 1e-4);
    }
    near(savedByNextLevel(4, 1), 21.3 - 16.4, 0.1);
    expect(savedPerCharge(4, 20)).toBe(0);
  });
});

describe('energy buys youth, not arrival', () => {
  it('outside, every crossing takes the time of light and 2 k', () => {
    for (const k of [1 / 3, 0.25, 0.2]) {
      for (const d of DISTANCES) {
        for (const charge of CHARGES) {
          const c = planCrossing(d, charge, drive(k));
          near(c.behindLight, 2 * k, 1e-4);
          near(c.yearsOutside, d, 1e-7);
          near(2 * c.yearsPerBurn + c.yearsCoasting, c.yearsOutside, 1e-9 * d);
        }
      }
    }
  });
});

describe('the state at a moment', () => {
  const STEPS = 4_000;
  const flights = [...DISTANCES, 0.02].flatMap((d) =>
    CHARGES.map((charge) => [d, charge] as const),
  );

  it.each(flights)('runs on without a jump over %d light-years at charge %d', (d, charge) => {
    const c = planCrossing(d, charge);
    const dt = c.aboard / STEPS;
    const most = dt / c.drive.k / Math.LN2 + 1e-9;
    let last = { ...crossingAt(c, 0) };
    expect(last).toMatchObject({ part: 'burn', level: 0, lightYearsDone: 0, yearsOutside: 0 });
    for (let i = 1; i <= STEPS; i++) {
      const s = crossingAt(c, i * dt);
      expect(Math.abs(s.level - last.level)).toBeLessThanOrEqual(most);
      expect(s.lightYearsDone).toBeGreaterThanOrEqual(last.lightYearsDone);
      expect(s.yearsOutside).toBeGreaterThanOrEqual(last.yearsOutside);
      expect(s.lightYearsLeft).toBeLessThanOrEqual(last.lightYearsLeft);
      expect(s.turned).toBeGreaterThanOrEqual(last.turned);
      near(s.lightYearsDone + s.lightYearsLeft, d, d * 1e-9);
      last = { ...s };
    }
    const end = crossingAt(c, c.aboard);
    expect(end).toMatchObject({ part: 'arrived', level: 0, lightYearsLeft: 0, secondsLeft: 0 });
    expect(end.lightYearsDone).toBe(d);
    expect(end.yearsOutside).toBe(c.yearsOutside);
    expect(end.turned).toBe(1);
  });

  it('adds up to the distance and the years when flown in small steps by hand', () => {
    const c = planCrossing(4, 2);
    const steps = 200_000;
    const dt = c.aboard / steps;
    let distance = 0;
    let outside = 0;
    for (let i = 0; i < steps; i++) {
      const rapidity = crossingAt(c, (i + 0.5) * dt).level * Math.LN2;
      distance += Math.sinh(rapidity) * dt;
      outside += Math.cosh(rapidity) * dt;
    }
    near(distance / SECONDS_PER_YEAR / 4, 1, 1e-6);
    near(outside / SECONDS_PER_YEAR / c.yearsOutside, 1, 1e-6);
  });

  it('meets itself at the joins', () => {
    const c = planCrossing(27_000, 1);
    for (const join of [c.burn, c.burn + c.coast]) {
      const before = { ...crossingAt(c, join - 1e-9) };
      const after = crossingAt(c, join + 1e-9);
      near(before.level, after.level, 1e-7);
      near(before.lightYearsDone, after.lightYearsDone, 1e-3);
      near(before.yearsOutside, after.yearsOutside, 1e-3);
    }
  });

  it('turns in the middle, in one second, whatever the charge', () => {
    for (const charge of CHARGES) {
      const c = planCrossing(4, charge);
      const middle = c.aboard / 2;
      expect(crossingAt(c, middle - 0.51).turned).toBe(0);
      expect(crossingAt(c, middle).turned).toBeCloseTo(0.5, 9);
      expect(crossingAt(c, middle + 0.51).turned).toBe(1);
    }
  });

  it('holds still outside the crossing', () => {
    const c = planCrossing(4, 1);
    expect(crossingAt(c, -5)).toEqual(crossingAt(c, 0));
    expect(crossingAt(c, 99)).toEqual(crossingAt(c, c.aboard));
  });
});
