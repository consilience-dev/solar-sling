import { reasonOf } from '@/content';
import type { ArchetypeId, GalaxyMap, MapNode } from '@/contracts';
import { derive, makeRng } from '@/core';
import { ARCHETYPE_TABLE, REGION_WEIGHTS } from '@/gen/galaxy';
import { previewOf } from '@/gen/galaxy/tables';

const TUNING = {
  /** How much rarer a kind of system gets each time it is already on the map. */
  repeatWeight: 0.15,
  /** For kinds that do not normally occur in the region, used only when nothing else fits. */
  strangerWeight: 0.01,
  /** What it costs to meet a kind again, per stop that had it one, two, three or four stops back. */
  repeatCost: [1000, 1000, 10, 1],
  /** What it costs to break `keepsChoices`. Only a repeat within two stops is worse. */
  flatCost: 100,
  /** From this cost on, a riskier kind is the lesser evil. */
  tooClose: 10,
  /** Layer that is too early for the kinds in `NOT_FIRST`. */
  firstChoice: 1,
};

/** Kinds that end a run too easily for the first stop after home. */
const NOT_FIRST: readonly ArchetypeId[] = ['blackHole'];
/** Stops with a fixed place on the map. */
const FIXED: ReadonlySet<ArchetypeId> = new Set<ArchetypeId>(['outpost', 'sgrA']);
const EVERY_KIND = (Object.keys(ARCHETYPE_TABLE) as ArchetypeId[]).filter((id) => !FIXED.has(id));

/**
 * Changes the kind of a stop where a route would meet the same kind again within a few stops or the choice
 * would hold it twice, and wherever it is `hidden` because it is not good enough yet.
 * Makes a stop riskier only to keep a kind from coming back within three stops, or to keep the choices real
 * (see `keepsChoices`).
 */
export function withVariety(map: GalaxyMap, hidden: ReadonlySet<ArchetypeId>): GalaxyMap {
  const uses = new Map<ArchetypeId, number>();
  const nodes = map.nodes.map((node) => ({ ...node }));
  const kinds = (ids: readonly number[]) => ids.map((id) => nodes[id]!.archetype);

  for (const layer of map.layers) {
    for (const id of layer) {
      const node = nodes[id]!;
      const before = kinds(sources(map, [id]));
      const isSecondRest = node.archetype === 'outpost' && before.includes('outpost');
      if (node.layer === 0 || (FIXED.has(node.archetype) && !isSecondRest)) continue;
      const early = node.layer === TUNING.firstChoice ? NOT_FIRST : [];
      const taken = kinds(layer.filter((other) => other < id));
      const banned = new Set([...hidden, ...early, ...taken]);
      const costs = repeatCosts(map, id, nodes);
      for (const kind of EVERY_KIND) {
        if (!keepsChoices(map, id, kind, nodes))
          costs.set(kind, (costs.get(kind) ?? 0) + TUNING.flatCost);
      }
      if (isSecondRest || banned.has(node.archetype) || costs.has(node.archetype))
        redraw(node, banned, costs, uses);
    }
    for (const kind of kinds(layer)) uses.set(kind, (uses.get(kind) ?? 0) + 1);
  }
  return { ...map, nodes };
}

const sources = (map: GalaxyMap, ids: readonly number[]) =>
  map.edges.filter((e) => ids.includes(e.to)).map((e) => e.from);

/**
 * False when a fork that leads here would offer a single reason (fast, safe or rich) with this kind, or when
 * a route would then have two choices in a row without a safe stop.
 */
function keepsChoices(
  map: GalaxyMap,
  id: number,
  kind: ArchetypeId,
  nodes: readonly MapNode[],
): boolean {
  const stopsAfter = (from: number) => map.edges.filter((e) => e.from === from).map((e) => e.to);
  const reasonsAfter = (from: number) =>
    stopsAfter(from).map((to) => reasonOf(to === id ? kind : nodes[to]!.archetype));
  const isUnsafe = (from: number) => {
    const reasons = reasonsAfter(from);
    return reasons.length > 1 && !reasons.includes('safe');
  };
  return sources(map, [id]).every((from) => {
    const reasons = reasonsAfter(from);
    if (reasons.length < 2) return true;
    const neighbours = [...sources(map, [from]), ...stopsAfter(from)];
    return new Set(reasons).size > 1 && !(isUnsafe(from) && neighbours.some(isUnsafe));
  });
}

/** For each kind that a route may have met in the last stops before this one: how bad it would be to repeat it. */
function repeatCosts(
  map: GalaxyMap,
  id: number,
  nodes: readonly MapNode[],
): Map<ArchetypeId, number> {
  const costs = new Map<ArchetypeId, number>();
  let ids = [id];
  for (const cost of TUNING.repeatCost) {
    ids = [...new Set(sources(map, ids))];
    for (const stop of ids) {
      const { archetype } = nodes[stop]!;
      costs.set(archetype, (costs.get(archetype) ?? 0) + cost);
    }
  }
  return costs;
}

function redraw(
  node: MapNode,
  banned: ReadonlySet<ArchetypeId>,
  costs: ReadonlyMap<ArchetypeId, number>,
  uses: ReadonlyMap<ArchetypeId, number>,
): void {
  const { risk } = ARCHETYPE_TABLE[node.archetype];
  const costOf = (id: ArchetypeId) => costs.get(id) ?? 0;
  const free = EVERY_KIND.filter((id) => !banned.has(id));
  const gentle = free.filter(
    (id) => ARCHETYPE_TABLE[id].risk <= risk && costOf(id) < TUNING.tooClose,
  );
  const open = gentle.length > 0 ? gentle : free;
  const least = Math.min(...open.map(costOf));
  const choices = open.filter((id) => costOf(id) === least);
  const weights = choices.map(
    (id) =>
      (REGION_WEIGHTS[node.region][id] ?? TUNING.strangerWeight) *
      TUNING.repeatWeight ** (uses.get(id) ?? 0),
  );
  const archetype = choices[makeRng(derive(node.seed, 'variety')).weighted(weights)]!;
  const { boostFactor } = ARCHETYPE_TABLE[archetype];
  Object.assign(node, { archetype, boostFactor, preview: previewOf(archetype, boostFactor) });
}
