import type { ArchetypeId, BalanceConfig, GalaxyMap } from '@/contracts';
import { applyLifeline, generateMap } from '@/gen/galaxy';
import { generateLeg } from '@/gen/leg';
import { generateSystem, homeSystem } from '@/gen/systems';
import type { ContentSource } from './content';
import { withVariety } from './variety';

/** Kinds whose generator is still a placeholder. The map does not offer them. */
const UNBUILT: ReadonlySet<ArchetypeId> = new Set<ArchetypeId>([
  'blackHole',
  'pulsar',
  'xrayBinary',
  'supernovaRemnant',
]);

/** Maps, systems and flight courses from the generators. */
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
    map: (config) => withVariety(generateMap(config, balance), UNBUILT),
    system(map, nodeId) {
      const node = map.nodes[nodeId]!;
      const ctx = context(map, nodeId);
      if (node.layer === 0) return homeSystem(node, ctx);
      return generateSystem(node, ctx);
    },
    leg: (map, fromNode) => generateLeg(map, fromNode, { balance }),
    // Certified gains arrive with the background worker; until then the rule estimates them.
    beforeChoice(map, run) {
      applyLifeline(map, run, balance, () => null);
    },
  };
}
