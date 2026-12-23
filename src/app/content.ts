import type {
  ArchetypeId,
  BalanceConfig,
  GalaxyMap,
  LegSpec,
  MapNode,
  PaletteId,
  RegionId,
  ResourceKind,
  RunConfig,
  SystemSpec,
} from '@/contracts';
import { makeRng } from '@/core';
import { cruise, run } from '@/sim';

/** Where maps, systems and legs come from. */
export interface ContentSource {
  map(config: RunConfig): GalaxyMap;
  system(map: GalaxyMap, nodeId: number): SystemSpec;
  leg(map: GalaxyMap, fromNode: number): LegSpec;
}

interface Stop {
  fixture: string;
  archetype: ArchetypeId;
  name: string;
  boost: number;
  risk: number;
  loot: ResourceKind[];
}

const stop = (
  fixture: string,
  archetype: ArchetypeId,
  name: string,
  boost: number,
  risk: number,
  loot: ResourceKind[],
): Stop => ({ fixture, archetype, name, boost, risk, loot });

const HOME = stop('fxSunlike', 'sunlike', 'Ploob', 3, 1, ['fuel', 'snacks']);
const FINALE = stop('fxDock', 'sgrA', 'The Diner at Sagittarius A*', 1, 4, []);
/** Stops between home and the diner, three per layer, easiest first. */
const STOPS: readonly Stop[] = [
  stop('fxSunlike', 'sunlike', 'Honest Lantern', 3, 1, ['fuel', 'snacks']),
  stop('fxBinary', 'binary', 'The Waltzing Twins', 4, 2, ['fuel', 'scrap']),
  stop('fxEccentric', 'hotJupiter', 'Dizzy Dumpling', 3, 2, ['scrap']),
  stop('fxBelt', 'protoDisk', 'Floury Pancake', 3, 3, ['scrap']),
  stop('fxFlare', 'redDwarf', 'Grumpy Coal', 3, 3, ['snacks']),
  stop('fxBinary', 'binary', 'The Merry Spoons', 4, 2, ['fuel', 'scrap']),
  stop('fxPulsar', 'pulsar', 'Ticking Lighthouse', 4, 4, ['exotic']),
  stop('fxBlackHole', 'blackHole', 'Patient Plughole', 5, 5, ['exotic']),
  stop('fxShell', 'supernovaRemnant', 'Glowing Popcorn', 3, 3, ['scrap']),
];

/** Nodes per layer between the first and the last stop, and the bearing of each onward route. */
const ROUTE_BEARINGS = [-0.2, 0, 0.2];
/** The region of each layer, read by how far along the trip it is. */
const REGIONS: readonly RegionId[] = [
  'localArm',
  'sagittariusArm',
  'scutumArm',
  'normaArm',
  'bulge',
  'cmz',
  'nuclearCluster',
];
const PALETTES: readonly PaletteId[] = ['teal', 'rose', 'indigo', 'emerald', 'amber', 'violet'];

/**
 * A complete run made of the hand-made fixtures, until the generators exist. `layers` overrides the run
 * length (at least four); the browser test uses the shortest.
 */
export function fixtureContent(
  systems: Readonly<Record<string, SystemSpec>>,
  balance: BalanceConfig,
  layers?: number,
): ContentSource {
  const usable = STOPS.filter((s) => systems[s.fixture]);
  const pick = (fixture: string): SystemSpec => {
    const spec = systems[fixture];
    if (!spec) throw new Error(`content: there is no transit fixture ${fixture}`);
    return spec;
  };
  const stops = new WeakMap<MapNode, Stop>();

  function map(config: RunConfig): GalaxyMap {
    const count = layers ?? run.layerCount(config.length, balance);
    const last = count - 1;
    const table = run.legTable(count, balance);
    const rng = makeRng(config.seed).fork('fixture-map');
    const nodes: MapNode[] = [];
    const byLayer: number[][] = [];
    for (let layer = 0; layer < count; layer++) {
      const isEnd = layer === 0 || layer === last;
      const choices = isEnd ? [layer === 0 ? HOME : FINALE] : layerStops(usable, layer, last, rng);
      byLayer.push(
        choices.map((choice, i) => {
          const node: MapNode = {
            id: nodes.length,
            layer,
            region: layer === last ? 'sgrA' : REGIONS[scaled(layer, last, REGIONS.length)]!,
            radiusLy: table.radiusLy[layer]!,
            lateral: isEnd ? 0 : (i - (choices.length - 1) / 2) * 0.6,
            archetype: choice.archetype,
            tier: layer / last,
            seed: rng.u32(),
            name: choice.name,
            preview: { boost: choice.boost, risk: choice.risk, loot: choice.loot },
            boostFactor: 1,
            lifeline: false,
          };
          stops.set(node, choice);
          nodes.push(node);
          return node.id;
        }),
      );
    }
    return {
      seed: config.seed,
      nodes,
      edges: byLayer.slice(1).flatMap((targets, layer) =>
        byLayer[layer]!.flatMap((from) =>
          targets.map((to, i) => ({
            from,
            to,
            bearing: ROUTE_BEARINGS[targets.length === 1 ? 1 : i]!,
            legLy: table.legLy[layer]!,
          })),
        ),
      ),
      layers: byLayer,
      parW: byLayer.map((_, k) => run.parW(k, count, balance)),
      tauStarYears: table.tauStarYears,
      totalLy: table.radiusLy[0]!,
    };
  }

  function system(galaxy: GalaxyMap, nodeId: number): SystemSpec {
    const node = galaxy.nodes[nodeId]!;
    const { layer } = node;
    return {
      ...pick(stops.get(node)!.fixture),
      nodeId,
      name: node.name,
      archetype: node.archetype,
      region: node.region,
      tier: node.tier,
      exitBearings: galaxy.edges.filter((e) => e.from === nodeId).map((e) => e.bearing),
      dwPar: (galaxy.parW[layer + 1] ?? galaxy.parW[layer]!) - galaxy.parW[layer]!,
    };
  }

  function leg(galaxy: GalaxyMap, fromNode: number): LegSpec {
    const from = galaxy.nodes[fromNode]!;
    const edges = galaxy.edges.filter((e) => e.from === fromNode);
    const to = galaxy.nodes[edges[0]!.to]!;
    const last = galaxy.layers.length - 1;
    // fxFork has one destination per route bearing, in the same order.
    const template = cruise.fxFork;
    const palette = (layer: number) => PALETTES[layer % PALETTES.length]!;
    return {
      ...template,
      seed: from.seed,
      fromNode,
      legLy: edges[0]!.legLy,
      tauStarYears: galaxy.tauStarYears,
      destinations: edges.map((e) => ({
        ...template.destinations[ROUTE_BEARINGS.indexOf(e.bearing)]!,
        nodeId: e.to,
      })),
      backdrop: {
        ...template.backdrop,
        regionFrom: from.region,
        regionTo: to.region,
        radiusLyFrom: from.radiusLy,
        radiusLyTo: to.radiusLy,
        lateralFrom: from.lateral,
        lateralTo: to.lateral,
        paletteFrom: palette(from.layer),
        paletteTo: palette(to.layer),
        starDensity: to.layer / last,
        seed: from.seed,
      },
    };
  }

  return { map, system, leg };
}

/** Index into a list of `size` for step `layer` of `last`. */
const scaled = (layer: number, last: number, size: number): number =>
  Math.min(size - 1, Math.floor((layer / last) * size));

/** Three different stops, sliding from the easy to the hard end of the list. */
function layerStops(
  usable: readonly Stop[],
  layer: number,
  last: number,
  rng: { shuffle<T>(items: T[]): T[] },
): Stop[] {
  const width = ROUTE_BEARINGS.length;
  const spare = Math.max(0, usable.length - width);
  const start = last <= 2 ? 0 : Math.round(((layer - 1) / (last - 2)) * spare);
  return rng.shuffle(usable.slice(start, start + width));
}
