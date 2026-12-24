import { describe, expect, it } from 'vitest';
import type { RivalLine } from './ghost-race';
import { resultData, tipOf } from './race-result';
import { report as flown } from './report-fixture';

const report = { ...flown, seconds: 41, gates: 6, gatesOf: 6 };

const rival = (id: string, seconds: number, isOn = false): RivalLine =>
  ({
    id,
    name: id.toUpperCase(),
    color: '#fff',
    seconds,
    missed: 0,
    isOn,
    canRace: true,
    note: '',
  }) as RivalLine;

const ended = {
  report,
  flight: { entryW: 0, w: 1 },
  rivals: [rival('cadet', 52), rival('pilot', 42, true), rival('ace', 39)],
  race: { isBest: true, before: { seconds: 44, missed: 0, arrived: true }, lines: [], splits: [] },
  splits: [],
  canWatch: () => false,
};

describe('the result of a flight', () => {
  it('gives the medal of the best simulated pilot that was beaten', () => {
    expect(resultData(ended).medal).toEqual({ name: 'PILOT', tone: 'silver' });
    expect(resultData({ ...ended, report: { ...report, seconds: 38 } }).medal?.tone).toBe('gold');
    expect(resultData({ ...ended, report: { ...report, seconds: 60 } }).medal).toBeNull();
  });

  it('gives the par, and asks for a flight with few hits where hits end none', () => {
    expect(resultData(ended)).toMatchObject({
      isSafe: false,
      par: { seconds: 46.875, hits: null },
    });
    const safe = { ...ended, report: { ...report, isSafe: true } };
    expect(resultData(safe)).toMatchObject({ isSafe: true, par: { seconds: 46.875, hits: 1 } });
  });

  it('gives none for a ring missed, for practice, or for a flight that did not arrive', () => {
    for (const change of [{ gates: 5 }, { isPractice: true }, { outcome: 'wrecked' as const }])
      expect(resultData({ ...ended, report: { ...report, ...change } }).medal).toBeNull();
  });

  it('lists the ghosts that flew along, with the gap to each', () => {
    const { rivals, against } = resultData(ended);
    expect(against).toBe('pilot');
    expect(rivals).toHaveLength(1);
    expect(rivals[0]).toMatchObject({ id: 'pilot', gap: -1, isBeaten: true });
  });

  it('compares with the best ghost that was beaten, or else with the slowest', () => {
    const all = ended.rivals.map((them) => ({ ...them, isOn: true }));
    expect(resultData({ ...ended, rivals: all }).against).toBe('pilot');
    const slow = { ...report, seconds: 60 };
    expect(resultData({ ...ended, rivals: all, report: slow }).against).toBe('cadet');
  });

  it('gives the charge, the crossing it buys and the marks on the way, against the ghost of the headline', () => {
    expect(resultData(ended).system).toBeNull();
    const gap = (name: string, seconds: number) => ({ name, seconds, color: '#fff', text: '' });
    const splits = [
      { name: 'Gate open', seconds: 30, gaps: [gap('ACE', 2), gap('PILOT', -1)] },
      { name: 'Charge ×2', seconds: 33, gaps: [] },
      { name: 'Through the gate', seconds: 41, gaps: [gap('PILOT', -1)] },
    ];
    const { system } = resultData({
      ...ended,
      race: { ...ended.race, splits },
      report: { ...report, charge: 2 },
    });
    expect(system).toMatchObject({
      charge: 2,
      splits: [
        { name: 'Gate open', seconds: 30, gap: -1 },
        { name: 'Charge ×2', seconds: 33, gap: null },
      ],
    });
    expect(system!.splits).toHaveLength(2);
    expect(system!.crossing).toBeCloseTo(16.5, 0);
  });

  it('says how fast the stream was in both ways, and tells apart speeds near light', () => {
    const { start, end } = resultData(ended).light!;
    expect(start).toEqual({ share: 0, yearsPerYear: 0 });
    expect(end.share).toBeCloseTo(0.7616, 4);
    expect(end.yearsPerYear).toBeCloseTo(1.1752, 4);
    expect(resultData({ ...ended, isClose: true }).light).toBeNull();
  });
});

describe('the tip', () => {
  const at = (ring: number, seconds: number, name = 'Pilot') => ({ ring, seconds, name });

  it('names the stretch where the ghost gained the most', () => {
    expect(tipOf([at(0, 0.2), at(1, 2.5), at(2, 3)])).toBe(
      'Look for time between ring 1 and ring 2: the ghost of Pilot gained 2.3 s there.',
    );
    expect(tipOf([at(0, 1.5), at(1, 1.6)])).toContain('on the way to ring 1');
  });

  it('is silent when nothing was lost, or when the ghost changed in between', () => {
    expect(tipOf([])).toBe('');
    expect(tipOf([at(0, -1), at(1, -0.8)])).toBe('');
    expect(tipOf([at(0, -2, 'Ace'), at(1, 1, 'Cadet')])).toBe('');
  });
});
