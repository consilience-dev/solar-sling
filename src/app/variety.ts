import type { ArchetypeId, GalaxyMap, MapNode } from '@/contracts';
import { derive, makeRng } from '@/core';
import { ARCHETYPE_TABLE, REGION_WEIGHTS } from '@/gen/galaxy';
import { previewOf } from '@/gen/galaxy/tables';

const TUNING = {
  /** How much rarer a kind of system gets each time it is already on the map. */
  repeatWeight: 0.15,
  /** For kinds that do not normally occur in the region, used only when nothing else fits. */
  strangerWeight: 0.01,
};

/** Stops with a fixed place on the map. */
const FIXED: ReadonlySet<ArchetypeId> = new Set<ArchetypeId>(['outpost', 'sgrA']);
const EVERY_KIND = (Object.keys(ARCHETYPE_TABLE) as ArchetypeId[]).filter((id) => !FIXED.has(id));

/**
 * Changes the kind of a stop where a route would meet the same kind again within three stops or the choice
 * would hold it twice, and wherever it is `hidden` because its generator is not built yet. Never makes a stop riskier.
 */
export function withVariety(map: GalaxyMap, hidden: ReadonlySet<ArchetypeId>): GalaxyMap {
  const uses = new Map<ArchetypeId, number>();
  const nodes = map.nodes.map((node) => ({ ...node }));
  const kinds = (ids: readonly number[]) => ids.map((id) => nodes[id]!.archetype);

  for (const layer of map.layers) {
    for (const id of layer) {
      const node = nodes[id]!;
      const parents = sources(map, [id]);
      const before = kinds(parents);
      const isSecondRest = node.archetype === 'outpost' && before.includes('outpost');
      if (node.layer === 0 || (FIXED.has(node.archetype) && !isSecondRest)) continue;
      const beside = kinds(layer.filter((other) => other < id));
      const taken = new Set([...hidden, ...before, ...kinds(sources(map, parents)), ...beside]);
      if (taken.has(node.archetype)) redraw(node, taken, uses);
    }
    for (const kind of kinds(layer)) uses.set(kind, (uses.get(kind) ?? 0) + 1);
  }
  return { ...map, nodes };
}

const sources = (map: GalaxyMap, ids: readonly number[]) =>
  map.edges.filter((e) => ids.includes(e.to)).map((e) => e.from);

function redraw(
  node: MapNode,
  taken: ReadonlySet<ArchetypeId>,
  uses: ReadonlyMap<ArchetypeId, number>,
): void {
  const { risk } = ARCHETYPE_TABLE[node.archetype];
  const free = EVERY_KIND.filter((id) => !taken.has(id));
  const gentle = free.filter((id) => ARCHETYPE_TABLE[id].risk <= risk);
  const choices = gentle.length > 0 ? gentle : free;
  const weights = choices.map(
    (id) =>
      (REGION_WEIGHTS[node.region][id] ?? TUNING.strangerWeight) *
      TUNING.repeatWeight ** (uses.get(id) ?? 0),
  );
  const archetype = choices[makeRng(derive(node.seed, 'variety')).weighted(weights)]!;
  const { boostFactor } = ARCHETYPE_TABLE[archetype];
  Object.assign(node, { archetype, boostFactor, preview: previewOf(archetype, boostFactor) });
}
