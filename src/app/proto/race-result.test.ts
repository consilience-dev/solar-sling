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

  it('gives the medal of the Legend to who beats it, and says by how much though another ghost flew along', () => {
    const rivals = [...ended.rivals, rival('legend', 38)];
    const at = (seconds: number) =>
      resultData({ ...ended, rivals, report: { ...report, seconds } });
    const { medal, against, rivals: rows } = at(37.5);
    expect(medal).toEqual({ name: 'LEGEND', tone: 'expert' });
    expect(against).toBe('legend');
    expect(rows.map(({ id }) => id)).toEqual(['pilot', 'legend']);
    expect(rows[1]!.gap).toBe(-0.5);
    const behind = at(38.5);
    expect(behind.medal?.name).toBe('ACE');
    expect(behind.rivals.map(({ id }) => id)).toEqual(['pilot']);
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

  it('gives the charge, the time at the next star and the marks on the way, against the ghost of the headline', () => {
    expect(resultData(ended).system).toBeNull();
    const gap = (name: string, seconds: number) => ({ name, seconds, color: '#fff', text: '' });
    const splits = [
      { name: 'Gate open', seconds: 30, gaps: [gap('ACE', 2), gap('PILOT', -1)] },
      { name: 'Charge ×2', seconds: 33, gaps: [] },
      { name: 'Through the gate', seconds: 41, gaps: [gap('PILOT', -1)] },
    ];
    const { system, seconds, par } = resultData({
      ...ended,
      race: { ...ended.race, splits },
      report: { ...report, charge: 2 },
    });
    expect(system).toMatchObject({
      charge: 2,
      gate: 41,
      splits: [
        { name: 'Gate open', seconds: 30, gap: -1 },
        { name: 'Charge ×2', seconds: 33, gap: null },
        { name: 'Through the gate', seconds: 41, gap: -1 },
      ],
    });
    expect(seconds - 41).toBeCloseTo(11.9, 1);
    // Where the gate asks for more it is said in shares of that, over the longer crossing.
    const dear = resultData({ ...ended, report: { ...report, charge: 14.6, asks: 7.3 } });
    expect(dear.system!.charge).toBeCloseTo(2, 6);
    expect(dear.seconds - 41).toBeGreaterThan(seconds - 41);
    // The par is a time at the gate, and the least charge that opens it.
    expect(par!.seconds - 46.875).toBeCloseTo(16.8, 1);
  });

  it('ranks a system by the arrival, so that light can beat a quicker gate', () => {
    // The Pilot is at the next star at 54.
    const rivals = [rival('pilot', 54, true)];
    const at = (seconds: number, charge: number) =>
      resultData({ ...ended, rivals, report: { ...report, seconds, charge } });
    expect(at(39, 1).medal).toBeNull();
    expect(at(39, 1).rivals[0]!.gap).toBeCloseTo(1.8, 1);
    expect(at(41, 2).medal?.name).toBe('PILOT');
    // One that never came to the gate has no arrival.
    const lost = { ...report, outcome: 'wrecked' as const, charge: 0.4 };
    expect(resultData({ ...ended, rivals, report: lost }).seconds).toBe(41);
  });

  it('says how fast the stream was in both ways, and tells apart speeds near light', () => {
    const { start, end } = resultData(ended);
    expect(start).toEqual({ share: 0, yearsPerYear: 0 });
    expect(end.share).toBeCloseTo(0.7616, 4);
    expect(end.yearsPerYear).toBeCloseTo(1.1752, 4);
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
