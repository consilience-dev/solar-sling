import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import { generateSystem } from './index';
import { parEntryW } from './kit';
import { flyChain, paceOf, playReport, type SkillName } from './pilot-g6';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';

const stage = (seed: number, tier: number) => {
  const node = sampleNode('sunlike', seed, tier);
  return { p: sampleParams(node), spec: generateSystem(node, SAMPLE_CONTEXT) };
};
const mean = (list: number[]) => list.reduce((sum, x) => sum + x, 0) / list.length;

describe('the chain pilot', { timeout: 60_000 }, () => {
  const stages = [1, 2, 3].map((seed) => stage(seed, seed / 3));
  const reports = (skill: SkillName) =>
    stages.map(({ spec, p }) => playReport(spec, p, 1, { skill }));

  it('flies the same way every time and does not touch the stage', () => {
    const { spec, p } = stages[0]!;
    const before = JSON.stringify(spec);
    const fly = () => flyChain(spec, 1, parEntryW(p), { par: 0.3, skill: 'plain' });
    const [a, b] = [fly(), fly()];
    expect(a.swings.length).toBeGreaterThan(0);
    expect(b.swings).toEqual(a.swings);
    expect(b.realSeconds).toBe(a.realSeconds);
    expect(JSON.stringify(spec)).toBe(before);
  });

  it('adds up: swings give the medal measure, and holds and free flight the time', () => {
    const { spec, p } = stages[2]!;
    const f = flyChain(spec, 1, parEntryW(p), { par: 0.3 });
    const earned = f.swings.reduce((sum, k) => sum + k.earned, 0);
    expect(earned).toBeCloseTo(f.end.dwEarned, 9);
    expect(f.free).toHaveLength(f.swings.length + 1);
    expect(f.free.reduce((sum, t) => sum + t, 0)).toBeLessThan(f.realSeconds);
    expect(f.firstGrab.sim).toBe(f.swings[0]!.from);
  });

  it('chains more bodies and earns more when it is daring', () => {
    const [plain, daring] = [reports('plain'), reports('daring')];
    expect(mean(daring.map((r) => r.bodies))).toBeGreaterThan(mean(plain.map((r) => r.bodies)));
    expect(mean(daring.map((r) => r.score))).toBeGreaterThan(mean(plain.map((r) => r.score)));
    for (const r of [...plain, ...daring]) {
      expect(r.outcome).toBe('exited');
      expect(r.firstGrab.real).toBeLessThan(3);
    }
  });
});

describe('the pace of the clock', () => {
  it('rises with speed up to its cap', () => {
    expect(paceOf(0, false, DEFAULT_BALANCE)).toBeCloseTo(DEFAULT_BALANCE.run.paceTransit);
    expect(paceOf(2, false, DEFAULT_BALANCE)).toBeGreaterThan(paceOf(1, false, DEFAULT_BALANCE));
    expect(paceOf(20, false, DEFAULT_BALANCE)).toBe(DEFAULT_BALANCE.run.paceMax);
  });
});
