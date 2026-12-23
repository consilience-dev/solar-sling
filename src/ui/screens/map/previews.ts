import { HOME_SYSTEM_NAME } from '@/content';
import type {
  ArchetypeId,
  GalaxyMap,
  MapNode,
  RegionId,
  ResourceKind,
  RunState,
} from '@/contracts';
import { makeRng } from '@/core';
import type { UiStore } from '../../store';

/** A full-length galaxy and the states of the map screen worth looking at. For previews and tests only. */

/** Distances and pars as the generator makes them for a full run (07-economy §2). */
const LAYERS: Array<{ region: RegionId; radiusLy: number; kinds: ArchetypeId[] }> = [
  { region: 'localArm', radiusLy: 26700, kinds: ['sunlike'] },
  { region: 'localArm', radiusLy: 26076, kinds: ['redDwarf', 'binary', 'brownDwarf'] },
  {
    region: 'sagittariusArm',
    radiusLy: 25100,
    kinds: ['hotJupiter', 'protoDisk', 'outpost', 'blueGiant'],
  },
  { region: 'sagittariusArm', radiusLy: 23800, kinds: ['supernovaRemnant', 'redDwarf', 'triple'] },
  { region: 'scutumArm', radiusLy: 22000, kinds: ['redGiant', 'binary', 'whiteDwarf'] },
  { region: 'scutumArm', radiusLy: 19600, kinds: ['pulsar', 'blackHole', 'outpost', 'hotJupiter'] },
  { region: 'normaArm', radiusLy: 16500, kinds: ['blueGiant', 'xrayBinary', 'triple'] },
  { region: 'normaArm', radiusLy: 12400, kinds: ['whiteDwarf', 'pulsar', 'binary'] },
  { region: 'bulge', radiusLy: 7300, kinds: ['cluster', 'blackHole', 'redGiant'] },
  { region: 'cmz', radiusLy: 600, kinds: ['xrayBinary', 'cluster', 'binaryBlackHole'] },
  { region: 'nuclearCluster', radiusLy: 10, kinds: ['cluster', 'binaryBlackHole', 'blackHole'] },
  { region: 'sgrA', radiusLy: 0, kinds: ['sgrA'] },
];
const PAR_W = [0.3, 0.55, 0.84, 1.13, 1.42, 1.71, 2.0, 2.3, 2.6, 2.8, 2.9, 3.0];

/** Speed on offer and risk, as the generator rates each kind. */
const BOOST_RISK: Record<ArchetypeId, [boost: number, risk: number, factor: number]> = {
  sunlike: [2, 2, 1.0],
  redDwarf: [2, 2, 1.1],
  hotJupiter: [3, 3, 1.3],
  brownDwarf: [1, 1, 0.5],
  binary: [3, 3, 1.4],
  triple: [4, 4, 1.5],
  redGiant: [1, 2, 0.7],
  blueGiant: [2, 4, 1.0],
  whiteDwarf: [3, 3, 1.2],
  protoDisk: [2, 2, 0.8],
  supernovaRemnant: [3, 4, 1.3],
  pulsar: [4, 4, 1.6],
  blackHole: [4, 4, 1.6],
  xrayBinary: [5, 5, 1.8],
  binaryBlackHole: [5, 5, 2.5],
  cluster: [3, 3, 1.3],
  outpost: [1, 1, 0],
  sgrA: [5, 5, 0],
};
/** Up to 24 characters, the longest the generator makes. */
const NAMES = [
  'Vela Reach',
  'HD 44179 Ashfall',
  'The Cinder Twins',
  'Sable Meridian',
  'Erebus Drift',
  'Halcyon Threshold Beacon',
  'Tycho’s Wake',
  'Charybdis Deep',
  'Gliese 1187 Emberfall',
  'Lantern of Ix',
  'Perseverance Meridian IV',
];
const LOOT: readonly ResourceKind[] = ['fuel', 'snacks', 'scrap', 'exotic', 'boost'];

/** A first run: home, one stop, one choice, the Diner. */
const SHORT: typeof LAYERS = [
  { region: 'localArm', radiusLy: 26700, kinds: ['sunlike'] },
  { region: 'scutumArm', radiusLy: 17000, kinds: ['binary'] },
  { region: 'bulge', radiusLy: 5200, kinds: ['pulsar', 'redGiant'] },
  { region: 'sgrA', radiusLy: 0, kinds: ['sgrA'] },
];
const SHORT_PAR_W = [0.3, 1.2, 2.1, 3.0];

export function previewGalaxy(seed = 7, short = false): GalaxyMap {
  const rows = short ? SHORT : LAYERS;
  const rng = makeRng(seed);
  const nodes: MapNode[] = [];
  const layers = rows.map(({ region, radiusLy, kinds }, layer) =>
    kinds.map((archetype, i) => {
      const id = nodes.length;
      const slot = kinds.length === 1 ? 0 : (i / (kinds.length - 1)) * 2 - 1;
      const loot: ResourceKind[] = [...new Set([rng.pick(LOOT), rng.pick(LOOT)])];
      nodes.push({
        id,
        layer,
        region,
        radiusLy,
        lateral: slot * 0.82 + (kinds.length > 1 ? (rng.float() - 0.5) * 0.24 : 0),
        archetype,
        tier: layer / (rows.length - 1),
        seed: 1000 + id,
        name:
          archetype === 'sgrA'
            ? 'Sagittarius A*'
            : layer === 0
              ? HOME_SYSTEM_NAME
              : (NAMES[id % NAMES.length] ?? ''),
        preview: {
          boost: BOOST_RISK[archetype][0],
          risk: BOOST_RISK[archetype][1],
          loot: BOOST_RISK[archetype][2] > 0 ? loot : [],
        },
        boostFactor: BOOST_RISK[archetype][2],
        lifeline: false,
      });
      return id;
    }),
  );
  const edges = layers.slice(0, -1).flatMap((ids, layer) =>
    ids.flatMap((from) => {
      const a = nodes[from]!;
      const next = [...layers[layer + 1]!].sort(
        (x, y) => Math.abs(nodes[x]!.lateral - a.lateral) - Math.abs(nodes[y]!.lateral - a.lateral),
      );
      return next.slice(0, layer === 0 ? 3 : 2 + (from % 2)).map((to) => ({
        from,
        to,
        bearing: Math.max(-0.25, Math.min(0.25, (nodes[to]!.lateral - a.lateral) * 0.25)),
        legLy: a.radiusLy - nodes[to]!.radiusLy,
      }));
    }),
  );
  return {
    seed,
    nodes,
    edges,
    layers,
    parW: short ? SHORT_PAR_W : PAR_W,
    tauStarYears: 1090,
    totalLy: 26700,
  };
}

interface MapState {
  layer: number;
  w: number;
  snacks: number;
  heading: number;
  perks?: string[];
  short?: boolean;
}

/** Puts the ship at a layer, having flown through the middle systems of the ones before. */
function visit(s: UiStore, { layer, w, snacks, heading, perks = [], short = false }: MapState) {
  const map = previewGalaxy(short ? 8 : 7, short);
  const { run } = s.data.value;
  if (!run) return;
  const path = [0];
  for (let k = 0; k < layer; k++) {
    const options = map.edges.filter((e) => e.from === path[k]);
    path.push(options[(k + 1) % options.length]!.to);
  }
  const [step] = run.history;
  const flown = (nodeId: number, k: number) => ({
    ...step!,
    nodeId,
    medal: ((k * 2 + 1) % 4) as 1 | 3,
  });
  const next: RunState = {
    ...run,
    phase: 'map',
    layer,
    nodeId: path[layer]!,
    w,
    res: { ...run.res, snacks },
    perks: perks as RunState['perks'],
    exitBearing: heading,
    history: step ? path.slice(layer ? 0 : 1).map(flown) : [],
    stars: Math.round(layer * 2.4),
  };
  s.data.value = { ...s.data.value, map, run: next };
  s.mode.value = 'map';
}

export const MAP_PREVIEWS: Record<string, (s: UiStore) => undefined> = {
  'map-first': (s) => {
    visit(s, { layer: 0, w: 0.62, snacks: 1, heading: 0, short: true });
  },
  'map-choice': (s) => {
    visit(s, { layer: 1, w: 1.3, snacks: 1, heading: 0, short: true });
    const { map, run } = s.data.value;
    if (!map || !run) return;
    const nodes = map.nodes.map((n): MapNode => {
      const loot: ResourceKind[] = n.archetype === 'redGiant' ? ['fuel', 'snacks'] : ['exotic'];
      return { ...n, preview: { ...n.preview, loot } };
    });
    const res = { ...run.res, hull: run.stats.maxHull - 2 };
    s.data.value = { ...s.data.value, map: { ...map, nodes }, run: { ...run, res } };
  },
  map: (s) => {
    visit(s, { layer: 0, w: 0.62, snacks: 2, heading: 0.12 });
  },
  'map-mid': (s) => {
    visit(s, { layer: 5, w: 1.45, snacks: 2, heading: -0.3 });
    const { map } = s.data.value;
    const first = map?.edges.find((e) => e.from === s.data.value.run?.nodeId)?.to;
    if (!map) return;
    const nodes = map.nodes.map((n) => (n.id === first ? { ...n, lifeline: true } : n));
    s.data.value = { ...s.data.value, map: { ...map, nodes } };
  },
  'map-scanner': (s) => {
    visit(s, { layer: 3, w: 2.02, snacks: 2, heading: 0.05, perks: ['scanner'] });
  },
  'map-final': (s) => {
    visit(s, { layer: 10, w: 2.95, snacks: 2, heading: 0.4 });
  },
};
