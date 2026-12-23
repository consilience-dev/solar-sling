import type { ArchetypeId, NodePreview, RegionId } from '@/contracts/galaxy';
import type { ResourceKind } from '@/contracts/run';

export interface ArchetypeInfo {
  /** Gain offered relative to par. 0 where there is no speed to gain. */
  boostFactor: number;
  /** 1..5, shown on the map. */
  risk: number;
  loot: ResourceKind[];
}

/** 06-galaxy-and-systems §4. */
export const ARCHETYPE_TABLE: Record<ArchetypeId, ArchetypeInfo> = {
  sunlike: { boostFactor: 1.0, risk: 2, loot: ['fuel', 'scrap'] },
  redDwarf: { boostFactor: 1.1, risk: 2, loot: ['scrap', 'snacks'] },
  hotJupiter: { boostFactor: 1.3, risk: 3, loot: ['fuel'] },
  brownDwarf: { boostFactor: 0.5, risk: 1, loot: ['snacks'] },
  binary: { boostFactor: 1.4, risk: 3, loot: ['fuel', 'boost'] },
  triple: { boostFactor: 1.5, risk: 4, loot: ['scrap'] },
  redGiant: { boostFactor: 0.7, risk: 2, loot: ['fuel', 'snacks'] },
  blueGiant: { boostFactor: 1.0, risk: 4, loot: ['exotic', 'boost'] },
  whiteDwarf: { boostFactor: 1.2, risk: 3, loot: ['scrap'] },
  protoDisk: { boostFactor: 0.8, risk: 3, loot: ['fuel'] },
  supernovaRemnant: { boostFactor: 1.3, risk: 3, loot: ['scrap', 'exotic'] },
  pulsar: { boostFactor: 1.6, risk: 4, loot: ['exotic'] },
  blackHole: { boostFactor: 1.6, risk: 5, loot: ['exotic'] },
  xrayBinary: { boostFactor: 1.8, risk: 5, loot: ['exotic', 'fuel'] },
  binaryBlackHole: { boostFactor: 1.5, risk: 5, loot: ['exotic'] },
  cluster: { boostFactor: 1.3, risk: 3, loot: ['scrap', 'snacks', 'boost'] },
  outpost: { boostFactor: 0, risk: 1, loot: [] },
  sgrA: { boostFactor: 0, risk: 5, loot: [] },
};

/** Why a player would pick a stop. The map card says it in one word (FB3 §9). */
export type Headline = 'fast' | 'safe' | 'rich' | 'finale';

/** Same table as the map screen's `reasonOf`: more speed and danger, an easy stop, or a prize. */
export const HEADLINE: Record<ArchetypeId, Headline> = {
  hotJupiter: 'fast',
  binary: 'fast',
  triple: 'fast',
  pulsar: 'fast',
  blackHole: 'fast',
  xrayBinary: 'fast',
  binaryBlackHole: 'fast',
  sunlike: 'safe',
  redDwarf: 'safe',
  brownDwarf: 'safe',
  redGiant: 'safe',
  outpost: 'safe',
  blueGiant: 'rich',
  whiteDwarf: 'rich',
  protoDisk: 'rich',
  supernovaRemnant: 'rich',
  cluster: 'rich',
  sgrA: 'finale',
};

/**
 * A first run (FB3 §10): home, one stop with a signature of its own, a choice between a fast and a safe
 * stop, the Diner. One option is drawn for every entry.
 */
export const FIRST_RUN: ReadonlyArray<ReadonlyArray<readonly ArchetypeId[]>> = [
  [['sunlike']],
  [['binary', 'hotJupiter']],
  [['pulsar'], ['outpost', 'redGiant']],
  [['sgrA']],
];

/** 06-galaxy-and-systems §2, percent. */
export const REGION_WEIGHTS: Record<RegionId, Partial<Record<ArchetypeId, number>>> = {
  localArm: {
    redDwarf: 34,
    sunlike: 22,
    binary: 14,
    brownDwarf: 8,
    whiteDwarf: 8,
    hotJupiter: 6,
    triple: 4,
    redGiant: 4,
  },
  sagittariusArm: {
    redDwarf: 16,
    sunlike: 14,
    binary: 12,
    hotJupiter: 4,
    triple: 4,
    redGiant: 4,
    blueGiant: 12,
    protoDisk: 12,
    supernovaRemnant: 8,
    pulsar: 8,
    cluster: 6,
  },
  scutumArm: {
    redDwarf: 10,
    sunlike: 8,
    binary: 12,
    redGiant: 6,
    blueGiant: 12,
    protoDisk: 10,
    supernovaRemnant: 10,
    pulsar: 10,
    cluster: 8,
    xrayBinary: 8,
    blackHole: 6,
  },
  normaArm: {
    redDwarf: 4,
    binary: 10,
    whiteDwarf: 8,
    triple: 6,
    redGiant: 12,
    blueGiant: 8,
    supernovaRemnant: 8,
    pulsar: 10,
    cluster: 10,
    xrayBinary: 10,
    blackHole: 10,
    binaryBlackHole: 4,
  },
  bulge: {
    redDwarf: 8,
    binary: 8,
    whiteDwarf: 14,
    redGiant: 20,
    pulsar: 10,
    cluster: 12,
    xrayBinary: 12,
    blackHole: 10,
    binaryBlackHole: 6,
  },
  cmz: { blueGiant: 30, pulsar: 15, cluster: 25, xrayBinary: 15, binaryBlackHole: 15 },
  // Both giants are seen around the real centre. Without them a route from a cluster has only fast stops.
  nuclearCluster: {
    pulsar: 10,
    cluster: 30,
    xrayBinary: 10,
    blackHole: 15,
    binaryBlackHole: 15,
    blueGiant: 10,
    redGiant: 10,
  },
  sgrA: {},
};

/** Archetype a boost lifeline turns into, by region (G1 brief, requirement 6). */
export const REGION_BOOSTER: Record<RegionId, ArchetypeId> = {
  localArm: 'binary',
  sagittariusArm: 'pulsar',
  scutumArm: 'pulsar',
  normaArm: 'binaryBlackHole',
  bulge: 'binaryBlackHole',
  cmz: 'binaryBlackHole',
  nuclearCluster: 'binaryBlackHole',
  sgrA: 'binaryBlackHole',
};

/** Outer regions first: a radius belongs to the first region whose inner edge it reaches. 06 §1. */
const REGION_INNER_EDGE_LY: ReadonlyArray<[RegionId, number]> = [
  ['localArm', 25_000],
  ['sagittariusArm', 21_000],
  ['scutumArm', 15_000],
  ['normaArm', 10_000],
  ['bulge', 1_000],
  ['cmz', 100],
];

export function regionOfRadius(radiusLy: number): RegionId {
  for (const [region, innerLy] of REGION_INNER_EDGE_LY) if (radiusLy >= innerLy) return region;
  return radiusLy > 0 ? 'nuclearCluster' : 'sgrA';
}

/** Highest boostFactor that still shows 1, 2, 3 and 4 boost stars. */
const BOOST_STAR_LIMITS = [0.6, 0.9, 1.3, 1.7];

export function previewOf(archetype: ArchetypeId, boostFactor: number): NodePreview {
  const { risk, loot } = ARCHETYPE_TABLE[archetype];
  const boost = 1 + BOOST_STAR_LIMITS.filter((limit) => boostFactor > limit).length;
  return { boost, risk, loot: [...loot] };
}
