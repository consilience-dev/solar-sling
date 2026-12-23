/** Shared by the tests of this folder. */
import { type BalanceConfig, DEFAULT_BALANCE } from '@/contracts/balance';
import type { GalaxyMap, MapEdge, RegionId } from '@/contracts/galaxy';
import type { RunLength } from '@/contracts/run';
import { generateMap, outEdges } from '../galaxy';
import type { CourseLeg } from './contract';
import { generateLeg, legTier } from './index';

/** Flight numbers of contracts v7. Goes away when v7 is on main. */
export const balance: BalanceConfig = {
  ...DEFAULT_BALANCE,
  run: { ...DEFAULT_BALANCE.run, startW: 0.6 },
  cruise: {
    ...DEFAULT_BALANCE.cruise,
    steerRate: 0.9,
    steerMassK: 0.3,
    steerFuelPerSecond: 0,
    ringCount: 3,
    ringRadius: 50,
    lateralSpreadCu: 2600,
  },
};

export const mapOf = (seed: number, length: RunLength = 'full'): GalaxyMap =>
  generateMap({ seed, difficulty: 'main', length, reason: 'hungry', daily: null }, balance);

export interface Case {
  map: GalaxyMap;
  node: number;
  leg: CourseLeg;
  tier: number;
  region: RegionId;
  edges: MapEdge[];
  /** Par rapidity on this leg. */
  w: number;
}

export function casesOf(map: GalaxyMap): Case[] {
  return map.nodes
    .filter((node) => node.archetype !== 'sgrA')
    .map(({ id, layer }) => {
      const leg = generateLeg(map, id, { balance });
      const { regionTo: region } = leg.backdrop;
      const w = map.parW[layer + 1]!;
      return { map, node: id, leg, tier: legTier(map, id), region, edges: outEdges(map, id), w };
    });
}

/** Every leg of eleven maps, eight of them full length. */
export const cases = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((seed) => casesOf(mapOf(seed))),
  ...[9, 10, 11].flatMap((seed) => casesOf(mapOf(seed, 'snack'))),
];
export const nameOf = (c: Case): string => `seed ${c.map.seed} node ${c.node}`;

export const quantiles = (values: number[]): string => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.round(p * (sorted.length - 1))]!.toFixed(1);
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return `min ${at(0)}  p10 ${at(0.1)}  median ${at(0.5)}  p90 ${at(0.9)}  max ${at(1)}  mean ${mean.toFixed(1)}`;
};
