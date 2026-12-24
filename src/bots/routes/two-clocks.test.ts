import { describe, expect, it } from 'vitest';
import { CROSSINGS, crossingSeconds } from './clocks';
import type { Run } from './runs';
import { clockChecks } from './two-clocks';

const run = (finish: number, charge: number): Run => ({
  name: 'over the star',
  shape: {
    star: '',
    bright: 300,
    other: 'none' as const,
    isGap: false,
    hasMirror: true,
    side: 90,
    height: 67,
    speed: 341,
    swept: 150,
    past: [],
  },
  charge,
  passing: 300,
  inLight: 300,
  finish,
  ship: finish + crossingSeconds(charge, CROSSINGS[0]),
});
const verdicts = (...steady: Run[]): Record<string, string> =>
  Object.fromEntries(
    clockChecks({ steady, perfect: steady, obvious: [], clear: { perfect: [], steady: [] } }).map(
      (c) => [c.id, c.verdict] as const,
    ),
  );

/** What two searches of the Lighthouse's first version found for the steady pilot. */
const quick = run(13.26, 1.1);
const young = run(15.39, 2.28);
/** And the run that they had missed. */
const missed = run(13.2, 1.47);

describe('the choice between the clocks', () => {
  it('is there when the quickest run is far behind on the ship clock', () => {
    expect(verdicts(quick, young)).toEqual({ C4a: 'pass', C4b: 'pass', Z13: 'pass' });
  });

  it('is undone by one run that is good on both', () => {
    expect(verdicts(quick, young, missed)).toEqual({ C4a: 'fail', C4b: 'fail', Z13: 'fail' });
  });

  it('is undone by a nearly best run that costs next to nothing, however far behind the quickest is', () => {
    expect(verdicts(quick, young, run(13.4, 1.5)).C4b).toBe('fail');
  });

  it('asks a second of the steady pilot, and looks at the perfect one for the charge of the quickest run', () => {
    // The steady pilot's two of the Lighthouse's third version, and the first version's that failed.
    const calm = [run(8.66, 1.37), run(9.74, 2.14)];
    const sharp = [run(6.93, 1), run(8.72, 2.39)];
    const both = Object.fromEntries(
      clockChecks({
        steady: calm,
        perfect: sharp,
        obvious: [],
        clear: { perfect: [], steady: [] },
      }).map((c) => [c.id, c]),
    );
    expect(both.C4b!.verdict).toBe('pass');
    expect(both.Z13!.verdict).toBe('pass');
    expect(both.Z13!.says).toMatch(/^perfect: 1\.00.*Steady: 1\.37/);
    expect(verdicts(run(8.66, 1.37), run(9.74, 1.8)).C4b).toBe('fail');
  });

  it('is not there without a run', () => {
    expect(verdicts()).toEqual({ C4a: 'fail', C4b: 'fail', Z13: 'fail' });
  });
});
