import { describe, expect, it } from 'vitest';
import { FilmClock } from './clock';
import { report, type Sample } from './meter';
import { layersOf, lineOf, linesIn, shotAt } from './plan';
import { Scale } from './scale';
import { windowOf } from './window';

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
    const shot = { id: '1c', at: 2, dur: 2, engine: 'inside' };
    expect(linesIn(voice, 'inside', shot).map((v) => v.id)).toEqual(['D02']);
    expect(linesIn(voice, 'mira', shot).map((v) => v.id)).toEqual(['D01']);
    expect(linesIn(voice, 'outside', shot)).toEqual([]);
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
  const play = (s: Scale, gap: number, chip: number | null, code = 2) => {
    for (let i = 0; i < 200; i++) s.picture(gap, chip, code);
    return s.now;
  };
  it('stays full while pictures come in time', () => {
    const s = new Scale();
    s.enter('1a');
    expect(play(s, 16.7, 14)).toBe(1);
    expect(play(s, 16.7, null)).toBe(1);
  });
  it('stays full at 50 pictures a second, and after a stop', () => {
    const s = new Scale();
    s.enter('40');
    for (let i = 0; i < 200; i++) s.picture(i % 50 ? (i % 5 ? 16.7 : 33.4) : 250, 40, 2);
    expect(s.now).toBe(1);
  });
  it('stays full when the code is what takes long', () => {
    const s = new Scale();
    s.enter('42');
    expect(play(s, 33.4, null, 19)).toBe(1);
    expect(play(s, 33.4, 9, 19)).toBe(1);
  });
  it('goes down when they do not, never under four fifths, and is remembered', () => {
    const s = new Scale();
    s.enter('1a');
    expect(play(s, 40, 39)).toBe(0.8);
    s.enter('2a');
    expect(s.now).toBe(1);
    s.enter('1a');
    expect(s.now).toBe(0.8);
  });
});

describe('her window from outside', () => {
  it('tells every engine the same camera, in cm', () => {
    expect(windowOf('1b').window?.from[0]).toEqual([26, 6, 160]);
    expect(windowOf('2a')).toEqual({});
  });
});
