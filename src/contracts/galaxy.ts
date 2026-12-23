import type { ResourceKind } from './run';

/** Galactic regions crossed on the way in, outermost first. Basis: 06-galaxy-and-systems.md §1. */
export type RegionId =
  | 'localArm' // Orion Spur, the start
  | 'sagittariusArm'
  | 'scutumArm' // Scutum-Centaurus
  | 'normaArm' // Norma / near 3-kpc arm, bar ends
  | 'bulge' // bar and bulge
  | 'cmz' // Central Molecular Zone
  | 'nuclearCluster'
  | 'sgrA';

export const REGION_IDS: readonly RegionId[] = [
  'localArm', 'sagittariusArm', 'scutumArm', 'normaArm', 'bulge', 'cmz', 'nuclearCluster', 'sgrA',
];

/** Star system flavours. Each has a generator in src/gen/systems/<id>.ts. Basis: 06-galaxy-and-systems.md §3. */
export type ArchetypeId =
  | 'sunlike' // solitary F/G/K dwarf with planets
  | 'redDwarf' // compact M-dwarf system, flares
  | 'hotJupiter' // giant planet skimming its star
  | 'brownDwarf' // quiet, dim, few moons-as-planets
  | 'binary' // two stars, circumbinary planets
  | 'triple' // hierarchical triple
  | 'redGiant' // bloated giant, strong wind, optional pulsation
  | 'blueGiant' // O/B or Wolf-Rayet, radiation and wind
  | 'whiteDwarf' // tiny dense star with debris disk
  | 'protoDisk' // young star with gas and dust disk
  | 'supernovaRemnant' // expanding shell around a compact core
  | 'pulsar' // neutron star with sweeping beams
  | 'blackHole' // solitary stellar black hole
  | 'xrayBinary' // black hole or neutron star feeding on a companion, jets
  | 'binaryBlackHole' // inspiralling pair with gravitational waves
  | 'cluster' // dense star cluster core, many stars
  | 'outpost' // snack kiosk rest stop (shop)
  | 'sgrA'; // the finale

export const ARCHETYPE_IDS: readonly ArchetypeId[] = [
  'sunlike', 'redDwarf', 'hotJupiter', 'brownDwarf', 'binary', 'triple', 'redGiant', 'blueGiant',
  'whiteDwarf', 'protoDisk', 'supernovaRemnant', 'pulsar', 'blackHole', 'xrayBinary',
  'binaryBlackHole', 'cluster', 'outpost', 'sgrA',
];

export interface NodePreview {
  /** 1..5: how much speed the system offers relative to par. */
  boost: number;
  /** 1..5: how dangerous it is. */
  risk: number;
  /** Resource kinds the system is rich in. */
  loot: ResourceKind[];
}

export interface MapNode {
  id: number;
  /** 0 = home system; last layer = Sgr A*. */
  layer: number;
  region: RegionId;
  /** Galactocentric distance, ly. */
  radiusLy: number;
  /** Position across the map, -1..1 (east positive). */
  lateral: number;
  archetype: ArchetypeId;
  /** Difficulty tier 0..1 used by the system generator (rises toward the core). */
  tier: number;
  /** Seed for this node's SystemSpec. */
  seed: number;
  name: string;
  preview: NodePreview;
  /** Multiplier on par gain this archetype instance is built to offer (e.g. 0.5 quiet, 2.5 binary black hole). */
  boostFactor: number;
  /** True when the node was injected by the lifeline rule (07-economy §6). */
  lifeline: boolean;
}

export interface MapEdge {
  from: number;
  to: number;
  /** Onward bearing in the `from` system's Transit frame: radians from coreward (+y), positive toward +x. */
  bearing: number;
  /** Physical length of the leg, light-years. */
  legLy: number;
}

export interface GalaxyMap {
  seed: number;
  nodes: MapNode[];
  edges: MapEdge[];
  /** Node ids per layer. */
  layers: number[][];
  /** Par rapidity on arrival at each layer (index = layer). */
  parW: number[];
  /** Years of ship time that one ration represents. */
  tauStarYears: number;
  totalLy: number;
}
