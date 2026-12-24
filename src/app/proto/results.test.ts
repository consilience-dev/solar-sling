import { describe, expect, it } from 'vitest';
import { report } from './report-fixture';
import { pointingText, reportLine, uncounted } from './results';

describe('results line', () => {
  it('says everything on one line that can be pasted', () => {
    expect(reportLine(report)).toBe(
      'Momentum prototype, course 3: arrived in 34.3 s, par 46.9 s · hits 1, hull 3/4, rings 2/3, gone back for 1, longest chain 2 · ' +
        'speed 66% to 80% (top 85%) · fuel burned 61, boosts 2, empty tank 0.0 s · ' +
        'dodges 3, stalls 1, rocks broken 2, keel 300 at 4, speed scrubbed 512, drift 1.3 s · ' +
        'dodge back by belly skim 1, gate 0, distance 2, skims 2, near misses 4, glides 1, bounces 3, hints 2 · Rocket League pointing, ring camera, flew past ring 1 (ring camera), ring 3 (free camera) · controller, Rocket League turning, stabiliser off · ' +
        'frames 16.9 ms mean, 41 ms worst, high picture · thrust 120, turn 1, rocks 1.25',
    );
  });

  it('says what the sling did, on a ship that has one', () => {
    const sling = { pull: 1000, reach: 120, slings: 4, fuel: 9.25 };
    expect(reportLine({ ...report, keel: null, sling })).toContain(
      'sling 1000 at 120, slings 4 for 9.3 fuel, drift removed 212',
    );
    expect(reportLine({ ...report, keel: null })).toContain('no keel, drift removed 212');
  });

  it('names the other ending', () => {
    expect(reportLine({ ...report, outcome: 'wrecked' })).toContain('wrecked in');
  });

  it('says that a flight longer than a recording can be is not kept', () => {
    const flown = { isPractice: false, stabiliser: false };
    expect(uncounted({ ...flown, seconds: 299 })).toBe('');
    expect(uncounted({ ...flown, seconds: 301 })).toBe('Over 5 minutes: this flight is not kept.');
  });

  it('gives the seconds of each way of pointing when both were flown', () => {
    expect(pointingText({ rocket: 20.04, drive: 14.2 })).toBe(
      'Rocket League pointing 20.0 s, gravity drive 14.2 s',
    );
    expect(pointingText({ rocket: 0.2, drive: 30 })).toBe('gravity drive');
  });

  it('shows the decimals of a speed close to light speed', () => {
    expect(reportLine({ ...report, topSpeed: 0.9991 })).toContain('top 99.91%');
  });

  it('says when the rules were changed in mid-flight', () => {
    expect(reportLine({ ...report, isPractice: true })).toContain('course 3, practice: ');
  });

  it('keeps no time as a best that was flown with help or under two sets of rules', () => {
    expect(uncounted({ isPractice: false, stabiliser: false, seconds: 40 })).toBe('');
    expect(uncounted({ isPractice: true, stabiliser: false, seconds: 40 })).toContain('Practice');
    expect(uncounted({ isPractice: false, stabiliser: true, seconds: 40 })).toContain('stabiliser');
  });
});
