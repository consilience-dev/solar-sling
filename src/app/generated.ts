import { HOME_SYSTEM_NAME, systemName } from '@/content';
import type { ArchetypeId, BalanceConfig, GalaxyMap } from '@/contracts';
import { derive, makeRng } from '@/core';
import { applyLifeline, generateMap } from '@/gen/galaxy';
import { generateLeg } from '@/gen/leg';
import { ARCHETYPES, generateSystem, homeSystem } from '@/gen/systems';
import type { ReadyContent } from './content';
import { withVariety } from './variety';

const TUNING = {
  /** Draws before two stops may share a name. */
  nameTries: 20,
};

/** Kinds whose generator is still a placeholder. The map does not offer them. */
const UNBUILT: ReadonlySet<ArchetypeId> = new Set(
  Object.values(ARCHETYPES).flatMap(({ id, isPlaceholder }) => (isPlaceholder ? [id] : [])),
);

/** Names every stop after its final kind, because a name can hint at the kind. */
function withNames(map: GalaxyMap): GalaxyMap {
  const used = new Set([HOME_SYSTEM_NAME]);
  for (const node of map.nodes) {
    if (node.layer === 0) {
      node.name = HOME_SYSTEM_NAME;
      continue;
    }
    const rng = makeRng(derive(node.seed, 'name'));
    let name = systemName(rng, node.archetype);
    for (let i = 1; i < TUNING.nameTries && used.has(name); i++) {
      name = systemName(rng, node.archetype);
    }
    used.add(name);
    node.name = name;
  }
  return map;
}

/** Maps, systems and flight courses from the generators, made on the spot and without a certificate. */
export function generatedContent(balance: BalanceConfig): ReadyContent {
  /** Rations by kiosk, for the run in progress. */
  const kiosk = new Map<number, number>();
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
    map(config) {
      kiosk.clear();
      return withNames(withVariety(generateMap(config, balance), UNBUILT));
    },
    system(map, nodeId) {
      const node = map.nodes[nodeId]!;
      const ctx = context(map, nodeId);
      return node.layer === 0 ? homeSystem(node, ctx) : generateSystem(node, ctx);
    },
    leg: (map, fromNode) => generateLeg(map, fromNode, { balance }),
    // The rule gets no certified gains, because how many are known depends on the speed of the device, and
    // one seed must give one map. Its own estimate is the least that a certified layout offers.
    beforeChoice(map, run) {
      const { nodeId, rations } = applyLifeline(map, run, balance, () => null);
      if (nodeId !== null) kiosk.set(nodeId, rations);
    },
    kioskRations: (nodeId) => kiosk.get(nodeId) ?? 0,
  };
}
