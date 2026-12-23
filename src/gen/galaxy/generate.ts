import { reasonOf } from '@/content/reasons';
import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { ArchetypeId, GalaxyMap, MapEdge, MapNode, RegionId } from '@/contracts/galaxy';
import type { RunConfig } from '@/contracts/run';
import { atan2, clamp } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { FINALE_NAME, HOME_NAME, runNamer } from './names';
import { layerCount, legTable, parW } from './run-math';
import { ARCHETYPE_TABLE, FIRST_RUN, previewOf, REGION_WEIGHTS, regionOfRadius } from './tables';

const TUNING = {
  /** Home. The three core layers follow it, as in every run. */
  firstRunDiskLayers: 1,
  /** Layers 1 to this one always offer a system of at most `gentleRisk`. */
  lastGentleLayer: 4,
  gentleRisk: 2,
  /** Too deadly for the first choice of a run, when nobody has met a system but home. */
  notFirst: ['blackHole'] as readonly ArchetypeId[],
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
  /** Orders tried for one hand before another is drawn. */
  shuffles: 24,
};

export interface GenerateOptions {
  nameOf?: (rng: Rng, archetype: ArchetypeId) => string;
}

/**
 * The balance of a first run: a snack run cut down to three systems and the Diner. Pass it to everything
 * that takes a balance, so that map, par curve and leg lengths agree.
 */
export const firstRunBalance = (balance: BalanceConfig): BalanceConfig => ({
  ...balance,
  run: { ...balance.run, diskLayersSnack: TUNING.firstRunDiskLayers },
});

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
  barred: readonly ArchetypeId[],
): ArchetypeId[] {
  for (let i = 0; i < TUNING.drawTries; i++) {
    const hand = drawDistinct(rng, region, count);
    if (hand.some((id) => barred.includes(id))) continue;
    const gentle = hand.some((id) => ARCHETYPE_TABLE[id].risk <= TUNING.gentleRisk);
    if ((gentle || !needsGentle) && !sameSet(hand, previous)) return hand;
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
interface Source extends Stop {
  /** The choice that led here had no safe stop, so the next one has to. */
  needsSafe: boolean;
}

const isSafe = (stop: Pick<Stop, 'archetype'>): boolean => reasonOf(stop.archetype) === 'safe';

const gap = (a: Stop, b: Stop): number => Math.abs(a.lateral - b.lateral);
/** Nearest first. */
const byGap = (a: Stop, to: readonly Stop[]): Stop[] =>
  [...to].sort((p, q) => gap(a, p) - gap(a, q) || p.id - q.id);

/** True when no route leads from a system to another of the same kind. */
const alwaysChanges = (from: readonly Stop[], routes: readonly Stop[][]): boolean =>
  routes.every((r, i) => r.every((b) => b.archetype !== from[i]!.archetype));

/** True when every fork offers at least two reasons to choose: fast, safe or rich. */
const alwaysDiffers = (routes: readonly Stop[][]): boolean =>
  routes.every((r) => r.length < 2 || new Set(r.map((b) => reasonOf(b.archetype))).size > 1);

/** True when no route has two choices in a row without a safe stop. */
const restsInTime = (from: readonly Source[], routes: readonly Stop[][]): boolean =>
  routes.every((r, i) => r.length < 2 || !from[i]!.needsSafe || r.some(isSafe));

const isGood = (from: readonly Source[], routes: readonly Stop[][]): boolean =>
  alwaysChanges(from, routes) && alwaysDiffers(routes) && restsInTime(from, routes);

/**
 * Targets per source: the two or three nearest, with every target reached at least once. Null when the
 * arrangement does not allow that, or when the links break one of the rules above.
 */
function linkNearest(rng: Rng, from: readonly Source[], to: readonly Stop[]): Stop[][] | null {
  const nearest = from.map((a) => byGap(a, to));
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
  return isGood(from, routes) ? routes : null;
}

/**
 * Near the core every system leads to all of the next layer, less one of its own kind. That one has to be
 * the farthest, because a gap in the middle of the fan would leave no room for a flight course.
 */
function linkAll(from: readonly Source[], to: readonly Stop[]): Stop[][] | null {
  const routes = from.map((a) => {
    const all = byGap(a, to);
    return all.at(-1)!.archetype === a.archetype ? all.slice(0, -1) : all;
  });
  return isGood(from, routes) ? routes : null;
}

function bearingBetween(from: MapNode, to: MapNode): number {
  const angle = atan2((to.lateral - from.lateral) * TUNING.bearingPerLateral, 1);
  return clamp(angle, -TUNING.maxBearing, TUNING.maxBearing);
}

/** Shuffles `hand` into an order that can be linked to the layer before it. Null when there is none. */
function arrange(
  rng: Rng,
  hand: ArchetypeId[],
  laterals: readonly number[],
  firstId: number,
  from: readonly Source[],
  intoCore: boolean,
): number[][] | null {
  for (let i = 0; i < TUNING.shuffles; i++) {
    rng.shuffle(hand);
    const to = hand.map((archetype, k) => ({ id: firstId + k, archetype, lateral: laterals[k]! }));
    const links = intoCore ? linkAll(from, to) : linkNearest(rng, from, to);
    if (links !== null) return links.map((r) => r.map((b) => b.id));
  }
  return null;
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
  const isFirstRun = layerTotal === FIRST_RUN.length;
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

  const nameOf = opts.nameOf ?? runNamer();

  const nameNode = (id: number, layer: number, archetype: ArchetypeId): string => {
    if (layer === finale) return FINALE_NAME;
    if (layer === 0 && !opts.nameOf) return HOME_NAME;
    const rng = stream('name', id);
    let name = nameOf(rng, archetype);
    for (let i = 1; i < TUNING.nameTries && usedNames.has(name); i++) name = nameOf(rng, archetype);
    return name;
  };

  let previous: ArchetypeId[] = [];
  /** Stops that some route reaches by a choice without a safe stop. */
  const needsSafe = new Set<number>();
  for (let layer = 0; layer < layerTotal; layer++) {
    const rng = stream('layer', layer);
    const radiusLy = table.radiusLy[layer]!;
    let region = regionOfRadius(radiusLy);
    if (layer === cmz) region = 'cmz';
    if (layer === cmz + 1) region = 'nuclearCluster';
    const needsGentle = layer < cmz && layer <= TUNING.lastGentleLayer;

    let hand: ArchetypeId[] = [layer === 0 ? 'sunlike' : 'sgrA'];
    let laterals = spreadLaterals(rng, hand.length);
    let routes: number[][] | null = layer === 0 ? [] : null;
    const from = (layers[layer - 1] ?? []).map((id) => ({
      ...nodes[id]!,
      needsSafe: needsSafe.has(id),
    }));
    for (let i = 0; i < TUNING.drawTries && routes === null; i++) {
      if (isFirstRun) {
        hand = rng.shuffle(FIRST_RUN[layer]!.map((options) => rng.pick(options)));
        laterals = spreadLaterals(rng, hand.length);
      } else if (layer < finale) {
        const barred = layer === 1 ? TUNING.notFirst : [];
        const count = balance.run.candidatesPerLayer;
        hand = drawCandidates(rng, region, count, needsGentle, previous, barred);
        if (outpostLayers.includes(layer)) hand.push('outpost');
        laterals = spreadLaterals(rng, hand.length);
      }
      routes = arrange(rng, hand, laterals, nodes.length, from, layer >= cmz);
    }
    if (routes === null) throw new Error(`layer ${layer} cannot be linked to the one before`);
    if (layer > 0) links.push(routes);
    previous = hand.filter((id) => id !== 'outpost');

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
    for (const route of routes) {
      if (route.length > 1 && !route.some((id) => isSafe(nodes[id]!)))
        for (const id of route) needsSafe.add(id);
    }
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
