import { HOME_SYSTEM_NAME, systemName } from '@/content';
import type { ArchetypeId, BalanceConfig, GalaxyMap, SystemSpec } from '@/contracts';
import { applyLifeline, generateMap } from '@/gen/galaxy';
import { generateLeg } from '@/gen/leg';
import { ARCHETYPES, generateSystem, homeSystem } from '@/gen/systems';
import { transit } from '@/sim';
import type { ReadyContent } from './content';

/** Hand-made systems that stand in while the generator is a placeholder. Entries without use can go. */
const BORROWED: Partial<Record<ArchetypeId, SystemSpec>> = {
  blackHole: transit.fxBlackHole,
  binaryBlackHole: transit.fxBlackHole,
  pulsar: transit.fxPulsar,
  xrayBinary: transit.fxJet,
  supernovaRemnant: transit.fxShell,
  sgrA: transit.fxDock,
};

/** The hand-made system flown instead of `spec`, or null when its generator is finished. */
export function standInFor(spec: SystemSpec): SystemSpec | null {
  const borrowed = BORROWED[spec.archetype];
  if (!borrowed || !ARCHETYPES[spec.archetype].isPlaceholder) return null;
  const { nodeId, name, region, tier, archetype, dwPar, exitBearings, backdrop } = spec;
  return { ...borrowed, nodeId, name, region, tier, archetype, dwPar, exitBearings, backdrop };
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
      const map = generateMap(config, balance, { nameOf: systemName });
      map.nodes[0]!.name = HOME_SYSTEM_NAME;
      kiosk.clear();
      return map;
    },
    system(map, nodeId) {
      const node = map.nodes[nodeId]!;
      const ctx = context(map, nodeId);
      if (node.layer === 0) return homeSystem(node, ctx);
      const spec = generateSystem(node, ctx);
      return standInFor(spec) ?? spec;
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
