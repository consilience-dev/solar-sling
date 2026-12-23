import type { BalanceConfig } from '@/contracts/balance';
import type { ArchetypeId, GalaxyMap, RegionId } from '@/contracts/galaxy';
import type { RunConfig, RunLength, RunState, StageResult } from '@/contracts/run';
import { START_RADIUS_LY } from '@/contracts/units';
import { BEFORE_PLAYTEST } from '@/sim/before-playtest';
import { layerCount, legTable, parW } from './run-math';
import { ARCHETYPE_TABLE, previewOf } from './tables';

/** Hand-built inputs for the galaxy tests. */

export const runConfig = (seed: number, length: RunLength = 'full'): RunConfig => ({
  seed,
  difficulty: 'main',
  length,
  reason: 'hungry',
  daily: null,
});

/** A run standing on `nodeId`; `flown` means its Transit is already over. */
export function runAt(
  map: GalaxyMap,
  nodeId: number,
  ship: { w: number; snacks: number; hungerMul?: number; flown: boolean },
  balance: BalanceConfig = BEFORE_PLAYTEST,
): RunState {
  const node = map.nodes[nodeId]!;
  const stage: StageResult = {
    nodeId,
    archetype: node.archetype,
    wIn: ship.w,
    wOut: ship.w,
    dwPar: 0,
    dwAce: 0,
    damageTaken: 0,
    tethers: 0,
    bestSling: 0,
    systemSeconds: 0,
    rationsUsed: 0,
    pickups: {},
    exitBearing: 0,
  };
  return {
    config: runConfig(map.seed),
    status: 'active',
    phase: ship.flown ? 'map' : 'transit',
    layer: node.layer,
    nodeId,
    targetNodeId: -1,
    w: ship.w,
    maxW: ship.w,
    res: { ...balance.run.start, snacks: ship.snacks },
    upgrades: {
      anchor: 0,
      coolant: 0,
      thrusters: 0,
      efficiency: 0,
      tank: 0,
      plating: 0,
      heatShield: 0,
      scoop: 0,
      pantry: 0,
      hydroponics: 0,
      predictor: 0,
      injector: 0,
      deflector: 0,
    },
    perks: [],
    usedPerks: [],
    stats: { ...balance.ship, hungerMul: ship.hungerMul ?? balance.ship.hungerMul },
    shipYears: 0,
    galaxyYears: 0,
    distanceLy: node.radiusLy,
    exitBearing: 0,
    entryQuality: 1,
    score: 0,
    history: ship.flown ? [stage] : [],
    offer: null,
  };
}

/** Full-length map with the given archetypes per layer, every node linked to all of the next layer. */
export function handMap(
  rows: ReadonlyArray<readonly ArchetypeId[]>,
  regions: readonly RegionId[],
  balance: BalanceConfig = BEFORE_PLAYTEST,
): GalaxyMap {
  const total = layerCount('full', balance);
  if (rows.length !== total) throw new Error(`expected ${total} layers`);
  const table = legTable(total, balance);
  const map: GalaxyMap = {
    seed: 1,
    nodes: [],
    edges: [],
    layers: [],
    parW: rows.map((_, k) => parW(k, total, balance)),
    tauStarYears: table.tauStarYears,
    totalLy: START_RADIUS_LY,
  };
  rows.forEach((row, layer) => {
    map.layers.push(
      row.map((archetype) => {
        const id = map.nodes.length;
        const { boostFactor } = ARCHETYPE_TABLE[archetype];
        map.nodes.push({
          id,
          layer,
          region: regions[layer]!,
          radiusLy: table.radiusLy[layer]!,
          lateral: 0,
          archetype,
          tier: 0,
          seed: id,
          name: `node ${id}`,
          preview: previewOf(archetype, boostFactor),
          boostFactor,
          lifeline: false,
        });
        return id;
      }),
    );
  });
  for (let k = 0; k + 1 < total; k++) {
    for (const from of map.layers[k]!) {
      for (const to of map.layers[k + 1]!) {
        map.edges.push({ from, to, bearing: 0, legLy: table.legLy[k]! });
      }
    }
  }
  return map;
}
