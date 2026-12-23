/** Finished runs for previews and tests. The numbers are plausible, not simulated. */
import type { ArchetypeId, GalaxyMap, RunState, StageResult } from '@/contracts';
import type { UiStore } from '../../store';
import { type Bests, bests, type Tally, tally } from './state';

const ROUTE: ReadonlyArray<[ArchetypeId, number, number]> = [
  ['sunlike', 0.3, 0.86],
  ['redDwarf', 0.86, 1.24],
  ['binary', 1.24, 1.86],
  ['pulsar', 1.86, 2.21],
  ['blackHole', 2.21, 2.9],
  ['xrayBinary', 2.9, 3.3],
];

function stages(map: GalaxyMap, count: number, base: StageResult): StageResult[] {
  return ROUTE.slice(0, count).map(([archetype, wIn, wOut], layer) => ({
    ...base,
    nodeId: map.layers[layer]![0]!,
    archetype,
    wIn,
    wOut,
    damageTaken: layer % 3 === 1 ? 1 : 0,
    bestSling: 0.12 + 0.03 * layer,
  }));
}

/** Ends the mock run in the given way after some systems. */
export function endRun(
  store: UiStore,
  status: RunState['status'],
  systems: number,
  patch: Partial<RunState> = {},
  before: Partial<Bests> = {},
  counts: Tally | null = null,
): undefined {
  const data = store.data.peek();
  const { run, map } = data;
  const base = run?.history[0];
  if (!run || !map || !base) throw new Error('endRun needs the mock run');
  const history = stages(map, systems, base);
  const last = history.at(-1)!;
  const node = map.nodes.find((n) => n.id === last.nodeId)!;
  bests.value = { score: null, daily: null, ...before };
  tally.value = counts;
  store.data.value = {
    ...data,
    offer: null,
    run: {
      ...run,
      status,
      phase: 'ended',
      offer: null,
      history,
      nodeId: node.id,
      layer: node.layer,
      w: last.wOut,
      maxW: last.wOut,
      distanceLy: node.radiusLy,
      shipYears: 7420,
      galaxyYears: 24180,
      score: 4570,
      ...patch,
    },
  };
  store.mode.value = 'ending';
}

const WIN: Partial<RunState> = {
  distanceLy: 0,
  shipYears: 9184,
  galaxyYears: 29412,
  score: 13870,
};

export const ENDING_PREVIEWS: Record<string, (s: UiStore) => undefined> = {
  ending: (s) => endRun(s, 'won', 6, WIN, { score: 11200 }),
  'ending-daily': (s) => {
    const { run } = s.data.peek();
    return endRun(
      s,
      'won',
      6,
      {
        ...WIN,
        score: 15470,
        config: { ...run!.config, daily: '2026-12-23', length: 'full', seed: 90210 },
      },
      { daily: 15980 },
      { perfects: 9, pickups: 44, cleanRings: 11, demolished: 4, flowSeconds: 38 },
    );
  },
  'ending-starved': (s) =>
    endRun(s, 'starved', 4, {
      res: { ...s.data.peek().run!.res, snacks: 0 },
      targetNodeId: s.data.peek().map!.layers[4]![0]!,
    }),
  'ending-destroyed': (s) => endRun(s, 'destroyed', 5, {}, { score: 9000 }),
  'ending-swallowed': (s) => endRun(s, 'swallowed', 5, {}, { score: 9000 }),
  'ending-abandoned': (s) => endRun(s, 'abandoned', 3, { score: 2660 }, { score: 9000 }),
};
