/** Shared by the tests of this folder. */
import type { CruiseHazard, LegSpec } from '@/contracts/cruise';
import type { GalaxyMap, MapEdge, RegionId } from '@/contracts/galaxy';
import type { RunLength } from '@/contracts/run';
import { SHIP_RADIUS_CU } from '@/contracts/units';
import { hypot } from '@/core/dmath';
import { BEFORE_PLAYTEST } from '@/sim/before-playtest';
import { generateMap, outEdges } from '../galaxy';
import { generateLeg, legTier } from './index';
import { distanceToLine, linesOf } from './lines';

export const balance = BEFORE_PLAYTEST;

export const mapOf = (seed: number, length: RunLength = 'full'): GalaxyMap =>
  generateMap({ seed, difficulty: 'main', length, reason: 'hungry', daily: null }, balance);

export interface Case {
  map: GalaxyMap;
  node: number;
  leg: LegSpec;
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

/** Debris in a row, one dodge apart sideways. */
export function clustersOf(leg: LegSpec): CruiseHazard[][] {
  const groups: CruiseHazard[][] = [];
  let group: CruiseHazard[] = [];
  for (const h of leg.hazards) {
    const last = group.at(-1);
    const step = last ? hypot(h.x - last.x, h.y - last.y) : 0;
    const follows = h.kind === 'debris' && Math.abs(step - balance.cruise.dodgeDistance) < 1e-6;
    if (!follows) {
      groups.push(group);
      group = [];
    }
    if (h.kind === 'debris') group.push(h);
  }
  return [...groups, group].filter((g) => g.length >= 3);
}

/** Rocks a pilot on the true line of `destination` flies into. */
export function gatesOn(leg: LegSpec, destination: number): CruiseHazard[] {
  const line = linesOf(leg.destinations).find(
    (l) => l.kind === 'true' && l.destination === destination,
  )!;
  return leg.hazards.filter(
    (h) => h.kind === 'debris' && distanceToLine(line, h, leg.length) < h.radius + SHIP_RADIUS_CU,
  );
}

export const quantiles = (values: number[]): string => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.round(p * (sorted.length - 1))]!.toFixed(1);
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return `min ${at(0)}  p10 ${at(0.1)}  median ${at(0.5)}  p90 ${at(0.9)}  max ${at(1)}  mean ${mean.toFixed(1)}`;
};
export const median = (values: number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
