import { describe, expect, it } from 'vitest';
import { FilmClock } from './clock';
import { report, type Sample } from './meter';
import { duckPoints, layersOf, lineOf, placeSound, shotAt } from './plan';
import { Scale } from './scale';

const samples = (gaps: number[]): Sample[] =>
  gaps.map((gap) => ({ shot: '1a', gap, code: 2, chip: null, scale: 1 }));

describe('the clock of the film', () => {
  it('runs evenly while the sound moves in jumps, and stays with it', () => {
    const clock = new FilmClock();
    let last = 0;
    for (let i = 1; i < 600; i++) {
      const sound = Math.floor((i / 60) * 47) / 47;
      const now = clock.step(1 / 60, sound);
      expect(now - last).toBeGreaterThan(0.01);
      expect(now - last).toBeLessThan(0.025);
      expect(Math.abs(now - sound)).toBeLessThan(0.05);
      last = now;
    }
  });
  it('skips ahead when a picture was late', () => {
    const clock = new FilmClock();
    expect(clock.step(0.016, 0.9)).toBe(0.9);
  });
});

describe('the plan', () => {
  const shots = [
    { id: '1a', at: 0, dur: 3, engine: 'outside' },
    { id: '1b', at: 3, dur: 2, engine: 'outside+mira' },
    { id: '18', at: 5, dur: 2, engine: 'inside+mira' },
  ];
  it('finds the shot that shows', () => {
    expect([0, 2.99, 3, 5, 99].map((t) => shotAt(shots, t))).toEqual([0, 0, 1, 2, 2]);
  });
  it('puts the hull over Mira, and Mira over the hallway', () => {
    expect(shots.map(layersOf)).toEqual([['outside'], ['mira', 'outside'], ['inside', 'mira']]);
  });
});

describe('whose lips move', () => {
  const voice = [
    { id: 'D01', file: null, at: 1, dur: 2, who: 'MIRA' },
    { id: 'D02', file: null, at: 3.4, dur: 2, who: 'HIM' },
    { id: 'D04', file: null, at: 7, dur: 2, who: 'OFFICER' },
  ];
  it('gives each engine only the words of the person it draws', () => {
    expect(lineOf(voice, 'mira', 2)?.id).toBe('D01');
    expect(lineOf(voice, 'inside', 2)).toBeUndefined();
    expect(lineOf(voice, 'inside', 4)?.id).toBe('D02');
    expect(lineOf(voice, 'inside', 8)).toBeUndefined();
    expect(lineOf(voice, 'outside', 2)).toBeUndefined();
  });
});

describe('a sound', () => {
  const hum = {
    id: 'S01',
    file: 'x',
    at: 2,
    until: 12,
    level: 0.5,
    fadeIn: 1,
    fadeOut: 2,
    loop: true,
  };
  it('fades in and out, and loops until it ends', () => {
    expect(placeSound(hum, 3, 0)).toEqual({
      ...{ start: 2, offset: 0, end: 12 },
      points: [
        { at: 2, gain: 0 },
        { at: 3, gain: 0.5 },
        { at: 10, gain: 0.5 },
        { at: 12, gain: 0 },
      ],
    });
  });
  it('starts in its middle when the film does', () => {
    const p = placeSound(hum, 3, 11)!;
    expect(p.offset).toBe(0);
    expect(p.points).toEqual([
      { at: 11, gain: 0.25 },
      { at: 12, gain: 0 },
    ]);
    expect(placeSound(hum, 3, 12)).toBeNull();
    expect(placeSound({ id: 'S02', file: 'x', at: 1 }, 4, 3)).toMatchObject({ offset: 2, end: 5 });
  });
});

describe('music under voices', () => {
  const lines = [
    { at: 2, dur: 1 },
    { at: 3.2, dur: 1 },
    { at: 8, dur: 1 },
  ];
  const duck = { attack: 0.1, release: 0.5 };
  it('stays down between lines that follow closely, and comes back after them', () => {
    const p = duckPoints(lines, 0.5, duck, 0);
    expect(p.map((q) => q.gain)).toEqual([1, 1, 0.5, 0.5, 1, 1, 0.5, 0.5, 1]);
    expect(p[3]!.at).toBeCloseTo(4.2);
    expect(p[4]!.at).toBeCloseTo(4.7);
  });
  it('is down at once when the film starts inside a line', () => {
    expect(duckPoints(lines, 0.5, duck, 2.5)[0]).toEqual({ at: 2.5, gain: 0.5 });
    expect(duckPoints(lines, 0.5, duck, 20)).toEqual([{ at: 20, gain: 1 }]);
  });
});

describe('the meter', () => {
  it('finds the slowest second and how long a dip lasts', () => {
    const r = report('1a', samples([...Array(60).fill(16.7), ...Array(30).fill(33.4), 16.7, 16.7]));
    expect(r.slowest).toBeLessThan(31);
    expect(r.late).toBe(30);
    expect(r.dip).toBeGreaterThan(900);
    expect(report('1a', samples(Array(60).fill(16.7))).dip).toBe(0);
  });
});

describe('the size of the picture', () => {
  const play = (s: Scale, gap: number, work: number | null) => {
    for (let i = 0; i < 200; i++) s.picture(gap, work);
    return s.now;
  };
  it('stays full while pictures come in time', () => {
    const s = new Scale();
    s.enter('1a');
    expect(play(s, 16.7, 14)).toBe(1);
    expect(play(s, 16.7, null)).toBe(1);
  });
  it('goes down when they do not, never under half, and is remembered', () => {
    const s = new Scale();
    s.enter('1a');
    expect(play(s, 40, 39)).toBe(0.5);
    s.enter('2a');
    expect(s.now).toBe(1);
    s.enter('1a');
    expect(s.now).toBe(0.5);
  });
});
