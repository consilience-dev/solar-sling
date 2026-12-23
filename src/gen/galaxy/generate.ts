import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { ArchetypeId, GalaxyMap, MapEdge, MapNode, RegionId } from '@/contracts/galaxy';
import type { RunConfig } from '@/contracts/run';
import { atan2, clamp } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { defaultName, FINALE_NAME, HOME_NAME } from './names';
import { layerCount, legTable, parW } from './run-math';
import { ARCHETYPE_TABLE, previewOf, REGION_WEIGHTS, regionOfRadius } from './tables';

const TUNING = {
  /** Layers 1 to this one always offer a system of at most `gentleRisk`. */
  lastGentleLayer: 4,
  gentleRisk: 2,
  outpostLayers: 2,
  firstOutpostLayer: 3,
  /** Candidates span -lateralSpan..lateralSpan. */
  lateralSpan: 0.8,
  /** Jitter as a fraction of the spacing between neighbours. */
  lateralJitter: 0.18,
  /** Chance that a node offers three onward routes when two would do. */
  thirdRouteChance: 0.5,
  bearingPerLateral: 0.25,
  maxBearing: 0.25,
  tierJitter: 0.05,
  nameTries: 8,
  /** Far above what the tables need; reaching it means the weights cannot satisfy the rules. */
  drawTries: 1000,
};

export interface GenerateOptions {
  nameOf?: (rng: Rng, archetype: ArchetypeId) => string;
}

export const outEdges = (map: GalaxyMap, nodeId: number): MapEdge[] =>
  map.edges.filter((edge) => edge.from === nodeId);

/** Distinct archetypes, drawn one after another in proportion to the region's weights. */
function drawDistinct(rng: Rng, region: RegionId, count: number): ArchetypeId[] {
  const ids = Object.keys(REGION_WEIGHTS[region]) as ArchetypeId[];
  const weights = ids.map((id) => REGION_WEIGHTS[region][id]!);
  const drawn: ArchetypeId[] = [];
  while (drawn.length < Math.min(count, ids.length)) {
    const i = rng.weighted(weights);
    drawn.push(ids[i]!);
    weights[i] = 0;
  }
  return drawn;
}

const sameSet = (a: readonly ArchetypeId[], b: readonly ArchetypeId[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id));

/** Redraws the whole hand until it meets the rules, which keeps the odds in line with the weights. */
function drawCandidates(
  rng: Rng,
  region: RegionId,
  count: number,
  needsGentle: boolean,
  previous: readonly ArchetypeId[],
): ArchetypeId[] {
  // The only node of a layer leads everywhere in the next one, so nothing there may be of its kind.
  const only = previous.length === 1 ? previous[0]! : null;
  for (let i = 0; i < TUNING.drawTries; i++) {
    const hand = drawDistinct(rng, region, count);
    const gentle = hand.some((id) => ARCHETYPE_TABLE[id].risk <= TUNING.gentleRisk);
    const fresh = only === null ? !sameSet(hand, previous) : !hand.includes(only);
    if ((gentle || !needsGentle) && fresh) return hand;
  }
  throw new Error(`no valid set of ${count} systems for region ${region}`);
}

/** West to east, evenly spread with jitter that cannot reorder neighbours. */
function spreadLaterals(rng: Rng, count: number): number[] {
  if (count === 1) return [0];
  const jitter = ((2 * TUNING.lateralSpan) / (count - 1)) * TUNING.lateralJitter;
  const reach = TUNING.lateralSpan - jitter;
  return Array.from(
    { length: count },
    (_, i) => -reach + (2 * reach * i) / (count - 1) + rng.range(-jitter, jitter),
  );
}

type Stop = Pick<MapNode, 'id' | 'archetype' | 'lateral'>;

/** No route leads from a system to another of the same kind. */
const isChange = (a: Stop, b: Stop): boolean => a.archetype !== b.archetype;

/**
 * Targets per source: the two or three nearest of another kind, with every target reached at least once.
 * Null when the arrangement does not allow that.
 */
function linkNearest(rng: Rng, from: readonly Stop[], to: readonly Stop[]): number[][] | null {
  const gap = (a: Stop, b: Stop): number => Math.abs(a.lateral - b.lateral);
  const nearest = from.map((a) =>
    to.filter((b) => isChange(a, b)).sort((p, q) => gap(a, p) - gap(a, q) || p.id - q.id),
  );
  const counts = from.map(() => (rng.chance(TUNING.thirdRouteChance) ? 3 : 2));
  const routes = from.map((_, i) => nearest[i]!.slice(0, counts[i]));
  for (const target of to) {
    if (routes.some((r) => r.includes(target))) continue;
    const sources = from
      .map((_, i) => i)
      .filter((i) => routes[i]!.length === 2 && nearest[i]![2] === target);
    if (sources.length === 0) return null;
    const closest = sources.reduce((a, b) =>
      gap(from[b]!, target) < gap(from[a]!, target) ? b : a,
    );
    routes[closest]!.push(target);
  }
  return routes.map((r) => r.map((b) => b.id));
}

/** Near the core every system leads to all of the next layer that are of another kind. */
const linkAll = (from: readonly Stop[], to: readonly Stop[]): number[][] =>
  from.map((a) => to.filter((b) => isChange(a, b)).map((b) => b.id));

function bearingBetween(from: MapNode, to: MapNode): number {
  const angle = atan2((to.lateral - from.lateral) * TUNING.bearingPerLateral, 1);
  return clamp(angle, -TUNING.maxBearing, TUNING.maxBearing);
}

/** Shuffles `hand` into an order that can be linked to the layer before it, and returns those links. */
function arrange(
  rng: Rng,
  hand: ArchetypeId[],
  laterals: readonly number[],
  firstId: number,
  from: readonly Stop[],
  intoCore: boolean,
): number[][] {
  for (let i = 0; i < TUNING.drawTries; i++) {
    rng.shuffle(hand);
    const to = hand.map((archetype, k) => ({
      id: firstId + k,
      archetype,
      lateral: laterals[k]!,
    }));
    const links = intoCore ? linkAll(from, to) : linkNearest(rng, from, to);
    if (links !== null) return links;
  }
  throw new Error(`no way to link ${hand.join(', ')} to the layer before`);
}

export function generateMap(
  config: RunConfig,
  balance: BalanceConfig,
  opts: GenerateOptions = {},
): GalaxyMap {
  const { seed } = config;
  const layerTotal = layerCount(config.length, balance);
  const table = legTable(layerTotal, balance);
  const finale = layerTotal - 1;
  const cmz = finale - 2;
  const stream = (...labels: Array<string | number>): Rng =>
    makeRng(derive(seed, 'galaxy', ...labels));

  const outpostChoices: number[] = [];
  for (let k = TUNING.firstOutpostLayer; k < cmz; k++) outpostChoices.push(k);
  const outpostLayers = stream('outposts').shuffle(outpostChoices).slice(0, TUNING.outpostLayers);

  const nodes: MapNode[] = [];
  const layers: number[][] = [];
  /** Per layer, per node: the nodes of the next layer it leads to. */
  const links: number[][][] = [];
  const usedNames = new Set<string>([FINALE_NAME]);

  const nameNode = (id: number, layer: number, archetype: ArchetypeId): string => {
    if (layer === finale) return FINALE_NAME;
    if (layer === 0 && !opts.nameOf) return HOME_NAME;
    const rng = stream('name', id);
    const nameOf = opts.nameOf ?? defaultName;
    let name = nameOf(rng, archetype);
    for (let i = 1; i < TUNING.nameTries && usedNames.has(name); i++) name = nameOf(rng, archetype);
    return name;
  };

  let previous: ArchetypeId[] = [];
  for (let layer = 0; layer < layerTotal; layer++) {
    const rng = stream('layer', layer);
    const radiusLy = table.radiusLy[layer]!;
    let region = regionOfRadius(radiusLy);
    let hand: ArchetypeId[];
    if (layer === 0) hand = previous = ['sunlike'];
    else if (layer === finale) hand = ['sgrA'];
    else {
      if (layer === cmz) region = 'cmz';
      if (layer === cmz + 1) region = 'nuclearCluster';
      const needsGentle = layer < cmz && layer <= TUNING.lastGentleLayer;
      hand = drawCandidates(rng, region, balance.run.candidatesPerLayer, needsGentle, previous);
      previous = [...hand];
      if (outpostLayers.includes(layer)) hand.push('outpost');
    }

    const laterals = spreadLaterals(rng, hand.length);
    if (layer > 0) {
      const from = layers[layer - 1]!.map((id) => nodes[id]!);
      links.push(arrange(rng, hand, laterals, nodes.length, from, layer >= cmz));
    }
    layers.push(
      hand.map((archetype, i) => {
        const id = nodes.length;
        const { boostFactor } = ARCHETYPE_TABLE[archetype];
        const jitter = rng.range(-TUNING.tierJitter, TUNING.tierJitter);
        const name = nameNode(id, layer, archetype);
        usedNames.add(name);
        nodes.push({
          id,
          layer,
          region,
          radiusLy,
          lateral: laterals[i]!,
          archetype,
          tier: clamp(layer / finale + jitter, 0, 1),
          seed: derive(seed, 'system', id),
          name,
          preview: previewOf(archetype, boostFactor),
          boostFactor,
          lifeline: false,
        });
        return id;
      }),
    );
  }

  const edges: MapEdge[] = [];
  for (let layer = 0; layer < finale; layer++) {
    layers[layer]!.forEach((id, i) => {
      for (const to of links[layer]![i]!.sort((p, q) => p - q)) {
        edges.push({
          from: id,
          to,
          bearing: bearingBetween(nodes[id]!, nodes[to]!),
          legLy: table.legLy[layer]!,
        });
      }
    });
  }

  return {
    seed,
    nodes,
    edges,
    layers,
    parW: layers.map((_, k) => parW(k, layerTotal, balance)),
    tauStarYears: table.tauStarYears,
    totalLy: table.radiusLy[0]!,
  };
}
