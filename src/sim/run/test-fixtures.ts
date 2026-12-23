/** Hand-made maps, specs and sim results for the run tests. */
import { type BalanceConfig, DEFAULT_BALANCE } from '@/contracts/balance';
import type { CruiseResult } from '@/contracts/cruise';
import type { ArchetypeId, GalaxyMap, MapNode } from '@/contracts/galaxy';
import type { ResourceKind, RunConfig, RunState } from '@/contracts/run';
import type { SystemSpec } from '@/contracts/system';
import type { TransitResult } from '@/contracts/transit';
import { legTable, parW } from './legs';

/** Today's balance, where hunger is off and food repairs the hull. */
export const FED: BalanceConfig = DEFAULT_BALANCE;

/**
 * The balance before the first playtest, with hunger on. The hunger rules stay in the code for other
 * modes, and their tests need numbers that a new tuning cannot move.
 */
export const B: BalanceConfig = {
  ...DEFAULT_BALANCE,
  run: {
    ...DEFAULT_BALANCE.run,
    startW: 0.3,
    start: { fuel: 60, snacks: 5, scrap: 0, exotic: 0, boost: 1, hull: 4 },
  },
  par: { ...DEFAULT_BALANCE.par, aceMaxSeconds: 40 },
  hunger: { ...DEFAULT_BALANCE.hunger, starveMode: 'death', snackHeal: 0 },
  difficulty: {
    appetizer: { hungerMul: 0.8, startSnacksBonus: 1.5, hullBonus: 1, starve: 'death' },
    main: { hungerMul: 1, startSnacksBonus: 0, hullBonus: 0, starve: 'death' },
    spicy: { hungerMul: 1.2, startSnacksBonus: -0.5, hullBonus: -1, starve: 'death' },
  },
};

export const config = (over: Partial<RunConfig> = {}): RunConfig => ({
  seed: 7,
  difficulty: 'main',
  length: 'full',
  reason: 'hungry',
  daily: null,
  ...over,
});

export const nothing = (): Record<ResourceKind, number> => ({
  fuel: 0,
  snacks: 0,
  scrap: 0,
  exotic: 0,
  boost: 0,
  hull: 0,
});

/** A map with `width` nodes per layer between home and Sgr A*, every node joined to the whole next layer. */
export function makeMap(layers = 12, width = 1, balance = B): GalaxyMap {
  const table = legTable(layers, balance);
  const map: GalaxyMap = {
    seed: 1,
    nodes: [],
    edges: [],
    layers: [],
    parW: Array.from({ length: layers }, (_, k) => parW(k, layers, balance)),
    tauStarYears: table.tauStarYears,
    totalLy: 26700,
  };
  for (let k = 0; k < layers; k++) {
    const count = k === 0 || k === layers - 1 ? 1 : width;
    const ids: number[] = [];
    for (let i = 0; i < count; i++) {
      const node: MapNode = {
        id: map.nodes.length,
        layer: k,
        region: 'localArm',
        radiusLy: table.radiusLy[k]!,
        lateral: 0,
        archetype: k === layers - 1 ? 'sgrA' : 'sunlike',
        tier: 0,
        seed: 1,
        name: '',
        preview: { boost: 1, risk: 1, loot: [] },
        boostFactor: 1,
        lifeline: false,
      };
      ids.push(node.id);
      map.nodes.push(node);
    }
    for (const from of map.layers[k - 1] ?? []) {
      for (const to of ids) map.edges.push({ from, to, bearing: 0, legLy: table.legLy[k - 1]! });
    }
    map.layers.push(ids);
  }
  return map;
}

/** The parts of a SystemSpec that the run logic reads. */
export function makeSpec(nodeId: number, archetype: ArchetypeId = 'sunlike'): SystemSpec {
  return {
    nodeId,
    archetype,
    entryLanes: [
      { offset: -100, label: 'port' },
      { offset: 0, label: 'centre' },
      { offset: 100, label: 'starboard' },
    ],
  } as unknown as SystemSpec;
}

export const transitResult = (run: RunState, over: Partial<TransitResult> = {}): TransitResult => ({
  outcome: 'exited',
  w: run.w,
  exitBearing: 0,
  res: { ...run.res },
  rationsUsed: 0,
  properSeconds: 0,
  systemSeconds: 0,
  damageTaken: 0,
  tethers: 0,
  bestSling: 0,
  dwGained: 0,
  collected: nothing(),
  perfects: 0,
  pickupCount: 0,
  ...over,
});

export const cruiseResult = (run: RunState, over: Partial<CruiseResult> = {}): CruiseResult => ({
  outcome: 'arrived',
  nodeId: run.targetNodeId,
  w: run.w,
  res: { ...run.res },
  rationsUsed: 0,
  shipYears: 0,
  galaxyYears: 0,
  entryQuality: 1,
  missDistance: 0,
  towed: false,
  damageTaken: 0,
  collected: nothing(),
  pickupCount: 0,
  cleanRings: 0,
  demolished: 0,
  bestFlow: 0,
  ...over,
});
