import { HOME_SYSTEM_NAME, runNamer } from '@/content';
import type { ArchetypeId, BalanceConfig, GalaxyMap } from '@/contracts';
import { derive, makeRng } from '@/core';
import { applyLifeline, generateMap } from '@/gen/galaxy';
import { generateLeg } from '@/gen/leg';
import { ARCHETYPES, generateSystem, homeSystem } from '@/gen/systems';
import type { ContentSource } from './content';
import { withVariety } from './variety';

/**
 * Kinds the map does not offer: placeholders, and those where a good player finds too little to do, which
 * means fewer than 4 swings and 5 pickups on more than one seed in five. A star like ours is home, and only home.
 */
const HIDDEN: ReadonlySet<ArchetypeId> = new Set<ArchetypeId>([
  'binaryBlackHole',
  'sunlike',
  'blueGiant',
  'triple',
  'protoDisk',
  ...Object.values(ARCHETYPES).flatMap(({ id, isPlaceholder }) => (isPlaceholder ? [id] : [])),
]);

/** Names every stop after its final kind, because a name can hint at the kind. */
function withNames(map: GalaxyMap): GalaxyMap {
  const nameOf = runNamer();
  for (const node of map.nodes) {
    node.name =
      node.layer === 0
        ? HOME_SYSTEM_NAME
        : nameOf(makeRng(derive(node.seed, 'name')), node.archetype);
  }
  return map;
}

/** Maps, systems and flight courses from the generators, made on the spot and without a certificate. */
export function generatedContent(balance: BalanceConfig): ContentSource {
  /** What the generators need to know about a stage besides its node. */
  const context = (map: GalaxyMap, nodeId: number) => {
    const { layer } = map.nodes[nodeId]!;
    const par = map.parW[layer]!;
    return {
      dwPar: (map.parW[layer + 1] ?? par) - par,
      exitBearings: map.edges.filter((e) => e.from === nodeId).map((e) => e.bearing),
      balance,
    };
  };
  return {
    map: (config) => withNames(withVariety(generateMap(config, balance), HIDDEN)),
    system(map, nodeId) {
      const node = map.nodes[nodeId]!;
      const ctx = context(map, nodeId);
      return node.layer === 0 ? homeSystem(node, ctx) : generateSystem(node, ctx);
    },
    leg: (map, fromNode) => generateLeg(map, fromNode, { balance }),
    // Certified gains arrive with the background worker; until then the rule estimates them.
    beforeChoice(map, run) {
      applyLifeline(map, run, balance, () => null);
    },
  };
}
