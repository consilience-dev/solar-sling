import { describe, expect, it } from 'vitest';
import type { Run } from './runs';
import { surpriseChecks } from './surprise';

const run = (seconds: number, side: number): Run => ({
  name: `at ${side}`,
  shape: { side, height: 50, speed: 300, swept: 150 },
  charge: 1,
  finish: seconds,
  ship: seconds + 20,
});
const verdicts = (perfect: Run[], steady: Run[], obvious = [run(20, 0)]) =>
  Object.fromEntries(
    surpriseChecks({ perfect, steady, obvious })
      .slice(0, 3)
      .map((c) => [c.id, c.verdict]),
  );
const three = [run(10, 0), run(10.1, 90), run(10.2, 180)];

describe('whether the best way is a surprise', () => {
  it('is one when three ways are close, and each pilot has their own', () => {
    const all = verdicts(three, [run(12, 90), run(12.5, 0)]);
    expect(all).toEqual({ N2a: 'pass', N2b: 'pass', N2c: 'pass' });
  });

  it('is none when the steady pilot is nearly as quick on the route of the perfect one', () => {
    expect(verdicts(three, [run(12, 90), run(12.1, 0)]).N2c).toBe('fail');
    expect(verdicts(three, [run(12, 0)]).N2c).toBe('fail');
  });

  it('counts two runs of one route once', () => {
    expect(verdicts([run(10, 0), run(10.1, 5), run(10.2, 90)], three).N2b).toBe('fail');
  });

  it('is undone by one quicker run, from whichever search', () => {
    expect(verdicts([...three, run(9, 0)], three).N2b).toBe('fail');
    expect(verdicts(three, three, [run(20, 0), run(10.5, 0)]).N2a).toBe('fail');
  });
});
