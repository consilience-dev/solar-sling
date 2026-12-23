import type { ArchetypeId, GalaxyMap, MapNode } from '@/contracts';
import { derive, makeRng } from '@/core';
import { ARCHETYPE_TABLE, REGION_WEIGHTS } from '@/gen/galaxy';
import { previewOf } from '@/gen/galaxy/tables';

const TUNING = {
  /** How much rarer a kind of system gets each time it is already on the map. */
  repeatWeight: 0.15,
  /** For kinds that do not normally occur in the region, used only when nothing else fits. */
  strangerWeight: 0.01,
  /** How many stops back a kind may not have been met, the most first. The map settles for less where it must. */
  lookBack: [4, 3, 2],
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
 * would hold it twice, and wherever it is `hidden` because its generator is not built yet. Never makes a stop riskier.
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
      const beside = [...hidden, ...early, ...kinds(layer.filter((other) => other < id))];
      const taken = TUNING.lookBack.map(
        (stops) => new Set([...beside, ...kinds(ancestors(map, id, stops))]),
      );
      if (isSecondRest || taken[0]!.has(node.archetype)) redraw(node, taken, uses);
    }
    for (const kind of kinds(layer)) uses.set(kind, (uses.get(kind) ?? 0) + 1);
  }
  return { ...map, nodes };
}

const sources = (map: GalaxyMap, ids: readonly number[]) =>
  map.edges.filter((e) => ids.includes(e.to)).map((e) => e.from);

/** Every stop a route may have passed in the last `stops` before this one. */
function ancestors(map: GalaxyMap, id: number, stops: number): number[] {
  const found: number[] = [];
  let ids = [id];
  for (let i = 0; i < stops; i++) {
    ids = [...new Set(sources(map, ids))];
    found.push(...ids);
  }
  return found;
}

/** `taken` lists what the new kind may not be, the strictest first. */
function redraw(
  node: MapNode,
  taken: readonly ReadonlySet<ArchetypeId>[],
  uses: ReadonlyMap<ArchetypeId, number>,
): void {
  const { risk } = ARCHETYPE_TABLE[node.archetype];
  const free = taken.map((kinds) => EVERY_KIND.filter((id) => !kinds.has(id)));
  const gentle = free.map((ids) => ids.filter((id) => ARCHETYPE_TABLE[id].risk <= risk));
  const choices = [...gentle, ...free].find((ids) => ids.length > 0)!;
  const weights = choices.map(
    (id) =>
      (REGION_WEIGHTS[node.region][id] ?? TUNING.strangerWeight) *
      TUNING.repeatWeight ** (uses.get(id) ?? 0),
  );
  const archetype = choices[makeRng(derive(node.seed, 'variety')).weighted(weights)]!;
  const { boostFactor } = ARCHETYPE_TABLE[archetype];
  Object.assign(node, { archetype, boostFactor, preview: previewOf(archetype, boostFactor) });
}
