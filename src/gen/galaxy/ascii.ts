import type { GalaxyMap, MapNode } from '@/contracts/galaxy';
import { outEdges } from './generate';

/** Plain-text map for logs and evidence: one block per layer, west to east, with onward node ids. */
export function mapToAscii(map: GalaxyMap): string {
  const lines = [`seed ${map.seed}, ${Math.round(map.totalLy)} ly, ${map.nodes.length} systems`];
  const describe = (node: MapNode): string => {
    const { boost, risk, loot } = node.preview;
    const cells = [
      `#${node.id}`.padStart(5),
      node.lateral.toFixed(2).padStart(6),
      (node.lifeline ? `${node.archetype}!` : node.archetype).padEnd(17),
      `boost ${'*'.repeat(boost).padEnd(5)} risk ${'!'.repeat(risk).padEnd(5)}`,
      loot.join('+').padEnd(18),
      node.name.padEnd(16),
      `> ${outEdges(map, node.id)
        .map((edge) => `#${edge.to}`)
        .join(' ')}`,
    ];
    return cells.join('  ').trimEnd();
  };
  map.layers.forEach((ids, k) => {
    const first = map.nodes[ids[0]!]!;
    lines.push(
      `[${k}] ${first.region}, ${Math.round(first.radiusLy)} ly out, par w ${map.parW[k]!.toFixed(2)}`,
      ...ids.map((id) => describe(map.nodes[id]!)),
    );
  });
  return lines.join('\n');
}
