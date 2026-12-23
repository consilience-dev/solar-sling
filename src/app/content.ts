import { HOME_SYSTEM_NAME } from '@/content';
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
  RunState,
  SystemSpec,
} from '@/contracts';
import { makeRng } from '@/core';
import { cruise, run, transit } from '@/sim';
import type { ServiceReport } from './worker/service';

/** Where maps, systems and legs come from. */
export interface ContentSource {
  map(config: RunConfig): GalaxyMap;
  /** Null while the system is still being prepared: ask again on the next tick. */
  system(map: GalaxyMap, nodeId: number): SystemSpec | null;
  leg(map: GalaxyMap, fromNode: number): LegSpec;
  /** A run starts. A source that prepares stages ahead keeps `run` and reads the ship's progress from it. */
  begin?(map: GalaxyMap, run: RunState): void;
  /** The phase, the destination or the map of the run changed. */
  follow?(): void;
  /** Called before each choice of a destination. May help the next stops so that the run stays winnable. */
  beforeChoice?(map: GalaxyMap, run: RunState): void;
  /** Lane that is safe without any input. Absent or undefined means the centre lane. */
  defaultLane?(nodeId: number): number | undefined;
  /** Best gain that is proven to be possible in a system, or null while nobody knows. */
  aceGainOf?(nodeId: number): number | null;
  /** Rations that a kiosk placed by `beforeChoice` hands out on docking. */
  kioskRations?(nodeId: number): number;
  /** How the preparation of stages is going, for tests. */
  report?(): ServiceReport;
  /** Set by the game: called when `aceGainOf` has learned something. */
  onChange?: () => void;
}

/** A source that has every system at once. */
export interface ReadyContent extends ContentSource {
  system(map: GalaxyMap, nodeId: number): SystemSpec;
}

interface Stop {
  spec: SystemSpec;
  archetype: ArchetypeId;
  name: string;
  boost: number;
  risk: number;
  loot: ResourceKind[];
}

const stop = (
  spec: SystemSpec,
  archetype: ArchetypeId,
  name: string,
  boost: number,
  risk: number,
  loot: ResourceKind[],
): Stop => ({ spec, archetype, name, boost, risk, loot });

const {
  fxSunlike,
  fxBinary,
  fxEccentric,
  fxBelt,
  fxFlare,
  fxGiant,
  fxShell,
  fxPulsar,
  fxJet,
  fxBlackHole,
  fxDock,
} = transit;

const HOME = stop(fxSunlike, 'sunlike', HOME_SYSTEM_NAME, 3, 1, ['fuel', 'snacks']);
const FINALE = stop(fxDock, 'sgrA', 'The Diner', 1, 4, []);
/** Stops between home and the diner, easiest first. */
const STOPS: readonly Stop[] = [
  stop(fxBinary, 'binary', 'The Cinder Twins', 4, 2, ['fuel', 'scrap']),
  stop(fxSunlike, 'sunlike', 'Vela Reach', 3, 1, ['fuel', 'snacks']),
  stop(fxEccentric, 'hotJupiter', 'HD 441790 Ashfall', 3, 2, ['scrap']),
  stop(fxBelt, 'protoDisk', 'Loom of Cassini', 3, 3, ['scrap']),
  stop(fxGiant, 'redGiant', 'Calypso’s Last Summer', 3, 3, ['fuel']),
  stop(fxFlare, 'redDwarf', 'The Crimson Vigil', 3, 3, ['snacks']),
  stop(fxShell, 'supernovaRemnant', 'Tycho’s Wake', 3, 3, ['scrap']),
  stop(fxPulsar, 'pulsar', 'Lantern of Ix', 4, 4, ['exotic']),
  stop(fxJet, 'xrayBinary', 'The Stolen Fire', 5, 4, ['exotic']),
  stop(fxBlackHole, 'blackHole', 'Erebus Deep', 5, 5, ['exotic']),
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
export function fixtureContent(balance: BalanceConfig, layers?: number): ReadyContent {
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
      const choices = isEnd ? [layer === 0 ? HOME : FINALE] : layerStops(layer, last, rng);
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
            // The fixtures are not tuned to par, so no leg is longer than the first. That keeps a run
            // winnable for a new player until the generated systems arrive.
            legLy: Math.min(table.legLy[layer]!, table.legLy[0]!),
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
    const last = galaxy.layers.length - 1;
    return {
      ...stops.get(node)!.spec,
      nodeId,
      name: node.name,
      archetype: node.archetype,
      region: node.region,
      tier: node.tier,
      exitBearings: galaxy.edges.filter((e) => e.from === nodeId).map((e) => e.bearing),
      // The same main colour as the end of the flight that led here, and a sky of its own.
      backdrop: {
        palette: palette(layer),
        accent: palette(layer + 1 + (nodeId % 3)),
        seed: node.seed,
        nebulaDensity: 0.5,
        starDensity: layer / last,
        features: layer === last ? ['coreGlow'] : ['galaxyBand'],
      },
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

/** Main sky colour of a layer. */
const palette = (layer: number): PaletteId => PALETTES[layer % PALETTES.length]!;

/** Index into a list of `size` for step `layer` of `last`. */
const scaled = (layer: number, last: number, size: number): number =>
  Math.min(size - 1, Math.floor((layer / last) * size));

/** Three different stops, sliding from the easy to the hard end of the list. */
function layerStops(layer: number, last: number, rng: { shuffle<T>(items: T[]): T[] }): Stop[] {
  const width = ROUTE_BEARINGS.length;
  const spare = Math.max(0, STOPS.length - width);
  const start = last <= 2 ? 0 : Math.round(((layer - 1) / (last - 2)) * spare);
  return rng.shuffle(STOPS.slice(start, start + width));
}
