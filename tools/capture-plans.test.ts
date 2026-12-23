import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts';
import { TRANSIT_FIXTURES } from '@/sim/transit';
import { type CapturePlan, capture, replay, sameEnd } from './capture-plans';

vi.setConfig({ testTimeout: 60_000 });

describe('capture plans', () => {
  const { spec } = TRANSIT_FIXTURES.fxSunlike;
  const found = capture(
    spec,
    { kind: 'generated', archetype: 'sunlike', seed: 0, tier: 0 },
    0.6,
    DEFAULT_BALANCE,
    { lanes: [1], budget: 500_000, searches: 1 },
  )!;
  const file = JSON.parse(JSON.stringify(found.file)) as CapturePlan;

  it('replays to the same end after a trip through JSON', () => {
    expect(file.plan.slings.length).toBeGreaterThan(1);
    expect(file.tape.reduce((sum, run) => sum + run.ticks, 0)).toBe(file.final.tick);
    expect(file.final.outcome).toBe('exited');
    expect(replay(file)).toEqual(file.final);
  });

  it('notices a tape that was changed', () => {
    const tape = file.tape.map((run, i) => (i === 1 ? { ...run, ticks: run.ticks + 1 } : run));
    expect(sameEnd(replay({ ...file, tape }), file.final)).toBe(false);
  });
});
