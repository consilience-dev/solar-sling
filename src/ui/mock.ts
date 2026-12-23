import { signal } from '@preact/signals';
import {
  type ArchetypeId,
  DEFAULT_BALANCE,
  type GalaxyMap,
  type HudModel,
  type MapNode,
  type RegionId,
  type RunState,
  UPGRADE_IDS,
  type UpgradeId,
} from '@/contracts';
import { createControls } from './bindings';
import type { UiStore } from './store';

/** Hand-written data for previews and tests. The numbers are plausible, not simulated. */

export const MOCK_HUD: HudModel = {
  mode: 'transit',
  beta: 0.9354,
  gamma: 2.828,
  w: 1.7,
  parW: 1.5,
  fuel: 62,
  maxFuel: 100,
  hull: 3,
  maxHull: 4,
  snacks: 4.6,
  maxSnacks: 8,
  boost: 2,
  maxBoost: 3,
  scrap: 145,
  exotic: 2,
  heat: 0.35,
  tetherHeat: 0.4,
  tethered: true,
  dwPreview: 0.082,
  shipYears: 9184,
  galaxyYears: 15320,
  distanceLy: 14210,
  legCostPreview: null,
  systemName: 'The Twins of Kora',
  regionName: 'Scutum-Centaurus Arm',
  ringsPassed: 0,
  ringsTotal: 0,
  score: 8450,
};

const LAYERS: Array<{ region: RegionId; radiusLy: number; archetypes: ArchetypeId[] }> = [
  { region: 'localArm', radiusLy: 26700, archetypes: ['sunlike'] },
  { region: 'sagittariusArm', radiusLy: 21400, archetypes: ['redDwarf', 'hotJupiter', 'outpost'] },
  { region: 'scutumArm', radiusLy: 16300, archetypes: ['binary', 'redGiant', 'protoDisk'] },
  { region: 'normaArm', radiusLy: 11200, archetypes: ['pulsar', 'blueGiant', 'whiteDwarf'] },
  { region: 'bulge', radiusLy: 5200, archetypes: ['blackHole', 'cluster', 'triple'] },
  { region: 'cmz', radiusLy: 600, archetypes: ['xrayBinary', 'binaryBlackHole'] },
  { region: 'sgrA', radiusLy: 0, archetypes: ['sgrA'] },
];

function mockMap(): GalaxyMap {
  const nodes: MapNode[] = [];
  const layers = LAYERS.map(({ region, radiusLy, archetypes }, layer) =>
    archetypes.map((archetype, i) => {
      const id = nodes.length;
      nodes.push({
        id,
        layer,
        region,
        radiusLy,
        lateral: archetypes.length === 1 ? 0 : (i / (archetypes.length - 1)) * 1.4 - 0.7,
        archetype,
        tier: layer / (LAYERS.length - 1),
        seed: 1000 + id,
        name: `Vesh ${4471 + id * 37}`,
        preview: {
          boost: 1 + ((id * 2) % 5),
          risk: 1 + ((id * 3) % 5),
          loot: i % 2 ? ['scrap', 'snacks'] : ['fuel'],
        },
        boostFactor: 1,
        lifeline: false,
      });
      return id;
    }),
  );
  const edges = layers.slice(0, -1).flatMap((ids, layer) =>
    ids.flatMap((from) =>
      (layers[layer + 1] ?? []).map((to) => {
        const a = nodes[from]!;
        const b = nodes[to]!;
        return { from, to, bearing: (b.lateral - a.lateral) * 0.6, legLy: a.radiusLy - b.radiusLy };
      }),
    ),
  );
  return {
    seed: 42,
    nodes,
    edges,
    layers,
    parW: layers.map((_, k) => 0.3 + (2.7 * k) / (layers.length - 1)),
    tauStarYears: 1600,
    totalLy: 26700,
  };
}

function mockRun(): RunState {
  const upgrades = Object.fromEntries(UPGRADE_IDS.map((id) => [id, 0])) as Record<
    UpgradeId,
    number
  >;
  return {
    config: { seed: 42, difficulty: 'main', length: 'snack', reason: 'hungry', daily: null },
    status: 'active',
    phase: 'transit',
    layer: 2,
    nodeId: 4,
    targetNodeId: -1,
    w: MOCK_HUD.w,
    maxW: MOCK_HUD.w,
    res: { fuel: 62, snacks: 4.6, scrap: 145, exotic: 2, boost: 2, hull: 3 },
    upgrades: { ...upgrades, anchor: 1, tank: 2 },
    perks: [],
    usedPerks: [],
    stats: DEFAULT_BALANCE.ship,
    shipYears: MOCK_HUD.shipYears,
    galaxyYears: MOCK_HUD.galaxyYears,
    distanceLy: MOCK_HUD.distanceLy,
    exitBearing: 0.12,
    entryQuality: 0.8,
    score: MOCK_HUD.score,
    history: [
      {
        nodeId: 0,
        archetype: 'sunlike',
        wIn: 0.3,
        wOut: 0.92,
        dwPar: 0.45,
        dwAce: 0.8,
        damageTaken: 0,
        tethers: 5,
        bestSling: 0.21,
        systemSeconds: 48,
        rationsUsed: 0.1,
        pickups: { scrap: 45, fuel: 20 },
        exitBearing: -0.2,
      },
    ],
    offer: {
      cards: [
        {
          kind: 'upgrade',
          id: 'anchor',
          level: 2,
          cost: { scrap: 60, exotic: 0 },
          affordable: true,
        },
        {
          kind: 'upgrade',
          id: 'plating',
          level: 3,
          cost: { scrap: 130, exotic: 2 },
          affordable: true,
        },
        {
          kind: 'supply',
          id: 'rations',
          level: 0,
          cost: { scrap: 200, exotic: 0 },
          affordable: false,
        },
      ],
    },
  };
}

/** A self-contained store whose actions change its own signals, so previews can be clicked through. */
export function createMockStore(): UiStore {
  const run = mockRun();
  const store: UiStore = {
    mode: signal('title'),
    hud: signal({ ...MOCK_HUD }),
    data: signal({ run, map: mockMap(), offer: run.offer, nextSystem: null }),
    quality: signal({
      tier: 'high',
      resolutionScale: 1,
      painterly: true,
      pixelMode: false,
      bloom: 0.8,
      reducedFlashing: false,
      exactBeaming: false,
      shake: 0.6,
    }),
    volumes: signal({ master: 0.8, music: 0.7, sfx: 0.9 }),
    paused: signal(false),
    toasts: signal([]),
    controls: createControls(),
    choosingLane: signal(false),
    actions: {
      startRun: () => {
        store.mode.value = 'map';
      },
      chooseDestination: () => {
        store.mode.value = 'cruise';
      },
      chooseUpgrade: () => {
        store.mode.value = 'map';
      },
      chooseLane: () => {},
      pause: (paused) => {
        store.paused.value = paused;
      },
      abandonRun: () => {
        store.paused.value = false;
        store.mode.value = 'ending';
      },
      setQuality: (q) => {
        store.quality.value = { ...store.quality.value, ...q };
      },
      setVolumes: (v) => {
        store.volumes.value = v;
      },
      backToTitle: () => {
        store.mode.value = 'title';
      },
    },
  };
  return store;
}
