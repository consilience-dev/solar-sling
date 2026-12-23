import { describe, expect, it } from 'vitest';
import type { GalaxyMap, RunConfig } from '@/contracts';
import { DEFAULT_BALANCE as B } from '@/contracts';
import { fxFork } from '@/sim/cruise';
import * as rules from '@/sim/run';
import { fxDock, fxSunlike } from '@/sim/transit';
import { PROFILES } from '../policies';
import { interval, report } from './report';
import { playRun } from './run-player';
import type { RunContent } from './types';

const config: RunConfig = {
  seed: 3,
  difficulty: 'appetizer',
  length: 'snack',
  reason: 'hungry',
  daily: null,
};

/** The shortest legal run: home, one Sun-like system, the diner. */
const content: RunContent = {
  map(): GalaxyMap {
    const table = rules.legTable(4, B);
    const node = (id: number) => ({
      id,
      layer: id,
      region: 'localArm' as const,
      radiusLy: table.radiusLy[id]!,
      lateral: 0,
      archetype: id === 3 ? ('sgrA' as const) : ('sunlike' as const),
      tier: 0,
      seed: id,
      name: `stop ${id}`,
      preview: { boost: 3, risk: 1, loot: [] },
      boostFactor: 1,
      lifeline: false,
    });
    return {
      seed: 1,
      nodes: [0, 1, 2, 3].map(node),
      edges: [0, 1, 2].map((k) => ({ from: k, to: k + 1, bearing: 0, legLy: table.legLy[2]! })),
      layers: [[0], [1], [2], [3]],
      parW: [0, 1, 2, 3].map((k) => rules.parW(k, 4, B)),
      tauStarYears: table.tauStarYears,
      totalLy: table.radiusLy[0]!,
    };
  },
  system: (map, nodeId) => ({
    ...(nodeId === 3 ? fxDock : fxSunlike),
    nodeId,
    archetype: map.nodes[nodeId]!.archetype,
    exitBearings: nodeId === 3 ? [] : [0],
  }),
  leg: (map, fromNode) => ({
    ...fxFork,
    fromNode,
    legLy: map.edges[fromNode]!.legLy,
    tauStarYears: map.tauStarYears,
    destinations: [{ ...fxFork.destinations[1]!, nodeId: fromNode + 1 }],
  }),
};

const trace = playRun(config, PROFILES.good, content, B);

describe('playRun', () => {
  it('plays from home to the diner', () => {
    expect(trace.status).toBe('won');
    expect(trace.stages.map((s) => s.layer)).toEqual([0, 1, 2, 3]);
    expect(trace.stages.map((s) => s.cruise !== null)).toEqual([true, true, true, false]);
  });

  it('carries the speed won in one system into the next', () => {
    // The flawless player, because a noisy one can fumble the only swing of a seed and leave slower.
    const { stages } = playRun(config, PROFILES.ace, content, B);
    expect(stages[0]!.wOut).toBeGreaterThan(B.run.startW);
    expect(stages[1]!.wIn).toBe(stages[0]!.wOut);
  });

  it('ends a run that starves, repeats exactly, and differs for another profile', () => {
    // The game is played with hunger off. The rules are kept, and so is their test.
    const hungry = structuredClone(B);
    hungry.hunger.starveMode = 'death';
    hungry.run.start.snacks = 0.1;
    // Hunger is off by default, so this test turns it on, and starts slowly to make the flight long.
    hungry.run.startW = 0.3;
    hungry.difficulty.appetizer.starve = 'death';
    hungry.difficulty.appetizer.hungerMul = 6;
    hungry.difficulty.appetizer.startSnacksBonus = 0;
    const lost = playRun(config, PROFILES.good, content, hungry);
    expect([lost.status, lost.layer]).toEqual(['starved', 0]);
    expect(playRun(config, PROFILES.good, content, hungry)).toEqual(lost);
    expect(playRun(config, PROFILES.novice, content, hungry).stages).not.toEqual(lost.stages);
  });
});

describe('report', () => {
  it('gives the Wilson interval', () => {
    const [low, high] = interval(8, 10);
    expect(low).toBeCloseTo(0.4902, 3);
    expect(high).toBeCloseTo(0.9433, 3);
  });

  it('counts wins and losses per profile', () => {
    const lost = { ...trace, status: 'starved' as const, layer: 1, endedIn: 'cruise' as const };
    const text = report('Test', [trace, trace, lost]);
    expect(text).toContain('| good | 3 | 67% |');
    expect(text).toContain('| good | starved | cruise | 1 | 1 |');
  });
});
