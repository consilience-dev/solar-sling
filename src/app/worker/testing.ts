/** A small map and a make-believe solver for the tests of this folder. */
import type { Certificate, GalaxyMap, LegSpec, MapNode, SystemSpec } from '@/contracts';
import { makeRng } from '@/core';
import type { GenKit } from './engine';
import type { SystemRequest } from './protocol';

/** `layers` layers with one home, three systems per layer and one finale, all joined to the next layer. */
export function testMap(layers = 5, seed = 7): GalaxyMap {
  const nodes: MapNode[] = [];
  const byLayer: number[][] = [];
  for (let layer = 0; layer < layers; layer++) {
    const count = layer === 0 || layer === layers - 1 ? 1 : 3;
    byLayer.push(
      Array.from({ length: count }, (_, i) => {
        const id = nodes.length;
        nodes.push({
          id,
          layer,
          region: layer === layers - 1 ? 'sgrA' : 'localArm',
          radiusLy: 1000 * (layers - layer),
          lateral: (i - (count - 1) / 2) * 0.5,
          archetype: layer === layers - 1 ? 'sgrA' : 'sunlike',
          tier: layer / layers,
          seed: seed * 1000 + id,
          name: `N${id}`,
          preview: { boost: 3, risk: 1, loot: [] },
          boostFactor: 1,
          lifeline: false,
        });
        return id;
      }),
    );
  }
  const edges = byLayer
    .slice(1)
    .flatMap((to, layer) =>
      byLayer[layer]!.flatMap((from) =>
        to.map((id, i) => ({ from, to: id, bearing: (i - 1) * 0.2, legLy: 1000 })),
      ),
    );
  return {
    seed,
    nodes,
    edges,
    layers: byLayer,
    parW: byLayer.map((_, k) => 0.3 + 0.3 * k),
    tauStarYears: 1000,
    totalLy: 1000 * layers,
  };
}

const spec = ({ node, exitBearings }: SystemRequest, name: string): SystemSpec =>
  ({
    nodeId: node.id,
    archetype: node.archetype,
    seed: node.seed,
    exitBearings,
    name,
  }) as SystemSpec;

/** Takes `steps` pauses per system. Results depend on the request alone. */
export function fakeKit(steps = 10): GenKit & { taken: Map<number, number> } {
  const taken = new Map<number, number>();
  return {
    taken,
    *system(request) {
      const rng = makeRng(request.node.seed);
      let sum = 0;
      for (let i = 0; i < steps; i++) {
        sum += rng.float();
        taken.set(request.node.id, (taken.get(request.node.id) ?? 0) + 1);
        yield;
      }
      const certificate = { wIn: request.wIn, ace: { dw: sum }, ok: true } as Certificate;
      return { spec: spec(request, `made ${sum}`), certificate, attempts: 1, usedFallback: false };
    },
    leg: (map, fromNode) => ({ fromNode, seed: map.seed }) as LegSpec,
    fallback: (request) => spec(request, 'fallback'),
  };
}
