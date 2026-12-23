/** Map nodes for tests and tools, until the galaxy map generator can supply them. */
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { ArchetypeId, MapNode, RegionId } from '@/contracts/galaxy';
import type { ResourceKind } from '@/contracts/run';
import { derive } from '@/core';
import type { GenContext, GenParams } from './types';

/** Boost, loot and home region per archetype: 06-galaxy-and-systems.md section 4. */
const PROFILE: Record<ArchetypeId, [boost: number, region: RegionId, loot: ResourceKind[]]> = {
  sunlike: [1, 'localArm', ['fuel', 'scrap']],
  redDwarf: [1.1, 'localArm', ['scrap', 'snacks']],
  hotJupiter: [1.3, 'localArm', ['fuel']],
  brownDwarf: [0.5, 'localArm', ['snacks']],
  binary: [1.4, 'sagittariusArm', ['fuel', 'boost']],
  triple: [1.5, 'normaArm', ['scrap']],
  redGiant: [0.7, 'bulge', ['fuel', 'snacks']],
  blueGiant: [1, 'sagittariusArm', ['exotic', 'boost']],
  whiteDwarf: [1.2, 'bulge', ['scrap']],
  protoDisk: [0.8, 'sagittariusArm', ['fuel']],
  supernovaRemnant: [1.3, 'scutumArm', ['scrap', 'exotic']],
  pulsar: [1.6, 'scutumArm', ['exotic']],
  blackHole: [1.6, 'normaArm', ['exotic']],
  xrayBinary: [1.8, 'bulge', ['exotic', 'fuel']],
  binaryBlackHole: [2.5, 'cmz', ['exotic']],
  cluster: [1.3, 'nuclearCluster', ['scrap', 'snacks', 'boost']],
  outpost: [0, 'scutumArm', []],
  sgrA: [1, 'sgrA', []],
};

export function sampleNode(archetype: ArchetypeId, seed: number, tier = 0.3): MapNode {
  const [boostFactor, region, loot] = PROFILE[archetype];
  return {
    id: seed,
    layer: 1,
    region,
    radiusLy: 20000,
    lateral: 0,
    archetype,
    tier,
    seed: derive(seed, 'sample', archetype),
    name: 'Testalia',
    preview: { boost: 3, risk: 2, loot },
    boostFactor,
    lifeline: false,
  };
}

const { startW, endParW, diskLayers } = DEFAULT_BALANCE.run;
export const SAMPLE_CONTEXT: GenContext = {
  dwPar: (endParW - startW) / (diskLayers + 2),
  exitBearings: [-0.12, 0.15],
  balance: DEFAULT_BALANCE,
};
export const sampleParams = (node: MapNode): GenParams => ({
  ...SAMPLE_CONTEXT,
  node,
  attempt: 0,
});
