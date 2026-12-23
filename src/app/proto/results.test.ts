import { describe, expect, it } from 'vitest';
import { type FlightReport, pointingText, reportLine, timeText, uncounted } from './results';

const report: FlightReport = {
  seed: 3,
  outcome: 'arrived',
  seconds: 34.26,
  par: 46.875,
  hits: 1,
  hull: 3,
  hullOf: 4,
  gates: 2,
  gatesOf: 3,
  goneBackFor: 1,
  longestChain: 2,
  fuelBurned: 61.4,
  boostsUsed: 2,
  emptySeconds: 0,
  dodges: 3,
  stalls: 1,
  driftRemoved: 212.4,
  flipResets: 1,
  gateResets: 0,
  distanceResets: 2,
  nearMisses: 4,
  glides: 1,
  bounces: 3,
  skims: 2,
  stabiliser: false,
  bonus: 0,
  hints: 2,
  entrySpeed: 0.664,
  endSpeed: 0.801,
  topSpeed: 0.853,
  pointing: { rocket: 34.26, drive: 0 },
  camera: 'ring',
  isPractice: false,
  misses: [
    { ring: 1, camera: 'ring' },
    { ring: 3, camera: 'free' },
  ],
  picture: 'high',
  device: 'pad',
  turning: 'classic',
  frameMean: 16.93,
  frameWorst: 41.2,
  sliders: { thrust: 120, turn: 1, rocks: 1.25 },
};

describe('results line', () => {
  it('says everything on one line that can be pasted', () => {
    expect(reportLine(report)).toBe(
      'Momentum prototype, course 3: arrived in 34.3 s, par 46.9 s · hits 1, hull 3/4, rings 2/3, gone back for 1, longest chain 2 · ' +
        'speed 66% to 80% (top 85%) · fuel burned 61, boosts 2, empty tank 0.0 s · ' +
        'dodges 3, stalls 1, drift removed 212 · ' +
        'dodge back by belly skim 1, gate 0, distance 2, skims 2, near misses 4, glides 1, bounces 3, hints 2 · Rocket League pointing, ring camera, flew past ring 1 (ring camera), ring 3 (free camera) · controller, Rocket League turning, stabiliser off · ' +
        'frames 16.9 ms mean, 41 ms worst, high picture · thrust 120, turn 1, rocks 1.25',
    );
  });

  it('names the other endings', () => {
    expect(reportLine({ ...report, outcome: 'towed' })).toContain('towed to the gate in');
    expect(reportLine({ ...report, outcome: 'wrecked' })).toContain('wrecked in');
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
    expect(uncounted({ isPractice: false, stabiliser: false })).toBe('');
    expect(uncounted({ isPractice: true, stabiliser: false })).toContain('Practice');
    expect(uncounted({ isPractice: false, stabiliser: true })).toContain('stabiliser');
  });

  it('compares a time with par and with the best one before it', () => {
    expect(timeText(42, 40)).toBe('2.0 s over par.');
    expect(
      timeText(38.5, 40, { isBest: true, missed: 0, before: { seconds: 41, missed: 0 } }),
    ).toBe('1.5 s under par. Your best here, by 2.5 s.');
    expect(timeText(39, 40, { isBest: false, missed: 0, before: { seconds: 37, missed: 0 } })).toBe(
      '1.0 s under par. Your best here is 37.0 s.',
    );
  });

  it('puts rings before time in a best', () => {
    const before = { seconds: 30, missed: 2 };
    expect(timeText(39, 40, { isBest: true, missed: 1, before })).toBe(
      '1.0 s under par. Your best here, by 1 ring.',
    );
    expect(timeText(29, 40, { isBest: false, missed: 3, before })).toBe(
      '11.0 s under par. Your best here is 30.0 s, with 2 rings missed.',
    );
  });
});
