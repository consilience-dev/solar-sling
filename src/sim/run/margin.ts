/** The ace margin and the lifeline rule (07-economy §6). */
import type { BalanceConfig } from '@/contracts/balance';
import type { GalaxyMap } from '@/contracts/galaxy';
import type { RunState } from '@/contracts/run';
import { cosh } from '@/core/dmath';
import { legRations } from './legs';

const TUNING = {
  /** System time one Transit takes in the estimate. */
  stageSeconds: 60,
  /** Most partial routes kept per node. Dropping one can only lower the margin, which errs toward helping. */
  maxPartials: 32,
};

/** A route flown as far as one node. */
interface PartialRoute {
  w: number;
  snacks: number;
  /** Lowest snack level after any leg so far. */
  low: number;
  node: number;
  prev: PartialRoute | null;
}

/** `a` is at least as good as `b` in every respect, so `b` can never lead to a better margin. */
const covers = (a: PartialRoute, b: PartialRoute): boolean =>
  a.w >= b.w && a.snacks >= b.snacks && a.low >= b.low;

function keep(list: PartialRoute[], next: PartialRoute): void {
  if (list.some((p) => covers(p, next))) return;
  const rest = list.filter((p) => !covers(next, p));
  rest.push(next);
  if (rest.length > TUNING.maxPartials) {
    rest.sort((a, b) => b.low - a.low || b.w - a.w);
    rest.length = TUNING.maxPartials;
  }
  list.splice(0, list.length, ...rest);
}

function routeOf(end: PartialRoute): number[] {
  const route: number[] = [];
  for (let p: PartialRoute | null = end; p; p = p.prev) route.unshift(p.node);
  return route;
}

/**
 * The lowest snack level on the rest of the trip when the ship, about to enter `fromNode`, gains the ace
 * amount everywhere on the best route to the finale. The level now is not counted, because no choice can
 * change it. It is the answer only at the finale, where no legs are left. A dead end gives -Infinity.
 *
 * Speed gained early and snacks saved early are both worth something later, so each node keeps every
 * partial route that no other one beats, layer by layer.
 */
export function aceMargin(
  run: Pick<RunState, 'w' | 'res' | 'layer' | 'stats'>,
  map: GalaxyMap,
  fromNode: number,
  aceGainOf: (nodeId: number) => number | null,
  balance: BalanceConfig,
): { margin: number; bestRoute: number[] } {
  const { maxSnacks, hungerMul } = run.stats;
  const { aceFactor, parSnackIncome } = balance.par;
  const transitRations = balance.hunger.transitRationsPerSecond * TUNING.stageSeconds * hungerMul;
  const nodes = new Map(map.nodes.map((n) => [n.id, n]));
  const lastLayer = map.layers.length - 1;
  const from = nodes.get(fromNode);
  if (!from) throw new Error(`run.aceMargin: the map has no node ${fromNode}`);
  if (from.layer === lastLayer) return { margin: run.res.snacks, bestRoute: [fromNode] };

  const partials = new Map<number, PartialRoute[]>([
    [fromNode, [{ w: run.w, snacks: run.res.snacks, low: Infinity, node: fromNode, prev: null }]],
  ]);
  for (let layer = from.layer; layer < lastLayer; layer++) {
    const dwPar = map.parW[layer + 1]! - map.parW[layer]!;
    for (const id of map.layers[layer]!) {
      const here = partials.get(id);
      if (!here) continue;
      const gain = aceGainOf(id) ?? aceFactor * dwPar * nodes.get(id)!.boostFactor;
      const edges = map.edges.filter((e) => e.from === id);
      for (const p of here) {
        const w = Math.min(balance.run.maxW, p.w + gain);
        const fed = Math.min(maxSnacks, p.snacks + parSnackIncome) - transitRations / cosh(p.w);
        for (const edge of edges) {
          const snacks = fed - legRations(edge.legLy, w, map.tauStarYears, hungerMul);
          const list = partials.get(edge.to) ?? [];
          partials.set(edge.to, list);
          keep(list, { w, snacks, low: Math.min(p.low, snacks), node: edge.to, prev: p });
        }
      }
    }
  }

  let best: PartialRoute | null = null;
  for (const id of map.layers[lastLayer]!) {
    for (const p of partials.get(id) ?? []) if (!best || p.low > best.low) best = p;
  }
  return best
    ? { margin: best.low, bestRoute: routeOf(best) }
    : { margin: Number.NEGATIVE_INFINITY, bestRoute: [] };
}

export function lifelineNeeded(margin: number, balance: BalanceConfig): boolean {
  return margin < balance.par.lifelineMargin;
}
