import { HOME_SYSTEM_NAME, systemName } from '@/content';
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
const BOOST_RISK: Record<ArchetypeId, [boost: number, risk: number]> = {
  sunlike: [2, 2],
  redDwarf: [2, 2],
  hotJupiter: [3, 3],
  brownDwarf: [1, 1],
  binary: [3, 3],
  triple: [4, 4],
  redGiant: [1, 2],
  blueGiant: [2, 4],
  whiteDwarf: [3, 3],
  protoDisk: [2, 2],
  supernovaRemnant: [3, 4],
  pulsar: [4, 4],
  blackHole: [4, 4],
  xrayBinary: [5, 5],
  binaryBlackHole: [5, 5],
  cluster: [3, 3],
  outpost: [1, 1],
  sgrA: [5, 5],
};
const LOOT: readonly ResourceKind[] = ['fuel', 'snacks', 'scrap', 'exotic', 'boost'];

export function previewGalaxy(seed = 7): GalaxyMap {
  const rng = makeRng(seed);
  const nodes: MapNode[] = [];
  const layers = LAYERS.map(({ region, radiusLy, kinds }, layer) =>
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
        tier: layer / (LAYERS.length - 1),
        seed: 1000 + id,
        name: layer === 0 ? HOME_SYSTEM_NAME : systemName(rng, archetype),
        preview: { boost: BOOST_RISK[archetype][0], risk: BOOST_RISK[archetype][1], loot },
        boostFactor: 1,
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
  return { seed, nodes, edges, layers, parW: PAR_W, tauStarYears: 1090, totalLy: 26700 };
}

type MapState = { layer: number; w: number; snacks: number; heading: number; perks?: string[] };

/** Puts the ship at a layer, having flown through the middle systems of the ones before. */
function visit(s: UiStore, { layer, w, snacks, heading, perks = [] }: MapState) {
  const map = previewGalaxy();
  const { run } = s.data.value;
  if (!run) return;
  const path = [0];
  for (let k = 0; k < layer; k++) {
    const options = map.edges.filter((e) => e.from === path[k]);
    path.push(options[(k + 1) % options.length]!.to);
  }
  const [step] = run.history;
  const next: RunState = {
    ...run,
    phase: 'map',
    layer,
    nodeId: path[layer]!,
    w,
    res: { ...run.res, snacks },
    perks: perks as RunState['perks'],
    exitBearing: heading,
    history: step ? path.map((nodeId) => ({ ...step, nodeId })) : [],
  };
  s.data.value = { ...s.data.value, map, run: next };
  s.mode.value = 'map';
}

const reachable = (s: UiStore): number[] => {
  const { map, run } = s.data.value;
  return map?.edges.filter((e) => e.from === run?.nodeId).map((e) => e.to) ?? [];
};

export const MAP_PREVIEWS: Record<string, (s: UiStore) => undefined> = {
  map: (s) => {
    visit(s, { layer: 0, w: 0.62, snacks: 5.2, heading: 0.12 });
  },
  'map-mid': (s) => {
    visit(s, { layer: 5, w: 1.45, snacks: 2.4, heading: -0.3 });
    const { map } = s.data.value;
    const [first, second] = reachable(s);
    if (!map) return;
    const nodes = map.nodes.map((n) => (n.id === first ? { ...n, lifeline: true } : n));
    // `closedNodes` is part of contracts v3.
    const data = { ...s.data.value, map: { ...map, nodes }, closedNodes: [second] };
    s.data.value = data;
  },
  'map-scanner': (s) => {
    visit(s, { layer: 3, w: 1.6, snacks: 4.1, heading: 0.05, perks: ['scanner'] });
  },
  'map-final': (s) => {
    visit(s, { layer: 10, w: 2.95, snacks: 1.6, heading: 0.4 });
  },
};
