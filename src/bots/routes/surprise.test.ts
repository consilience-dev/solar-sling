import { describe, expect, it } from 'vitest';
import type { Run } from './runs';
import { inContention, surpriseChecks } from './surprise';

const run = (seconds: number, side: number): Run => ({
  name: `at ${side}`,
  shape: {
    star: '',
    bright: 300,
    other: 'none' as const,
    isGap: false,
    hasMirror: true,
    side,
    height: 50,
    speed: 300,
    swept: 150,
    past: [],
  },
  charge: 1,
  passing: 300,
  inLight: 300,
  finish: seconds,
  ship: seconds + 20,
});
const verdicts = (perfect: Run[], steady: Run[], obvious = [run(20, 0)]) =>
  Object.fromEntries(
    surpriseChecks({ perfect, steady, obvious, clear: { perfect: [], steady: [] } })
      // The finish clock's come first, and each of the ship's clock says the same here.
      .reverse()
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
    const two = [run(10, 0), run(10.1, 5), run(10.2, 90)];
    expect(verdicts(two, two).N2b).toBe('fail');
  });

  it('counts the way over the star and its mirror image under it once', () => {
    const over = [run(10, 0), run(10.1, 90), run(10.2, -90)];
    expect(
      inContention({
        perfect: over,
        steady: over,
        obvious: [],
        clear: { perfect: [], steady: [] },
      }),
    ).toHaveLength(2);
    expect(verdicts(over, over).N2b).toBe('fail');
  });

  it('wants more than one place to fly, and not only three speeds', () => {
    const at = (speed: number, seconds: number): Run => {
      const r = run(seconds, 0);
      return { ...r, shape: { ...r.shape, speed } };
    };
    const speeds = [at(300, 10), at(500, 10.1), at(150, 10.2)];
    const runs = {
      perfect: speeds,
      steady: speeds,
      obvious: [],
      clear: { perfect: [], steady: [] },
    };
    expect(inContention(runs)).toHaveLength(3);
    expect(verdicts(speeds, speeds).N2b).toBe('fail');
    expect(verdicts([...speeds, run(10.1, 180)], speeds).N2b).toBe('pass');
  });

  it('takes two heights on one side for two roads only when they are half a bright line apart', () => {
    const at = (height: number, speed: number, seconds: number): Run => {
      const r = run(seconds, 0);
      return { ...r, shape: { ...r.shape, height, speed } };
    };
    // The bright line is 300 cu from the middle of the star.
    const lanes = (top: number): Run[] => [at(5, 300, 10), at(top, 500, 10.1), at(5, 150, 10.2)];
    expect(verdicts(lanes(150), lanes(150)).N2b).toBe('fail');
    expect(verdicts(lanes(160), lanes(160)).N2b).toBe('pass');
  });

  it('takes a way that is the best for one pilot on one clock only', () => {
    // Nobody is near the best of another here: front is the perfect pilot's, over and behind are the steady pilot's.
    const soak = { ...run(15, 180), ship: 24 };
    const runs = {
      perfect: [run(10, 0)],
      steady: [run(13, 90), soak],
      obvious: [run(20, 0)],
      clear: { perfect: [], steady: [] },
    };
    expect(inContention(runs).map((r) => r.name)).toEqual(['at 0', 'at 90', 'at 180']);
    expect(verdicts(runs.perfect, runs.steady).N2b).toBe('pass');
    // And a way that is no best, and not within 3% of one, does not count.
    expect(inContention({ ...runs, steady: [run(13, 90), run(14.5, 180)] })).toHaveLength(2);
  });

  it('is undone by one quicker run, from whichever search', () => {
    expect(verdicts([...three, run(6, 0)], [run(9, 0)]).N2b).toBe('fail');
    expect(verdicts(three, three, [run(20, 0), run(10.5, 0)]).N2a).toBe('fail');
  });
});
