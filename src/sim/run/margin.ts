/** The ace margin and the lifeline rule (07-economy §6). */
import type { BalanceConfig } from '@/contracts/balance';
import type { GalaxyMap, MapNode } from '@/contracts/galaxy';
import type { RunState } from '@/contracts/run';
import { cosh } from '@/core/dmath';
import { legRations, stageMaxW } from './legs';
import { isHungerOff } from './stats';

const TUNING = {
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

type AceGainOf = (nodeId: number) => number | null;
type Flyer = Pick<RunState, 'stats'>;

/** Snacks left once a tow that the last exit bearing makes unavoidable is paid. */
function afterOwedTow(
  run: Pick<RunState, 'res' | 'stats'> & { exitBearing?: number },
  balance: BalanceConfig,
): number {
  const owed = Math.abs(run.exitBearing ?? 0) > balance.run.maxExitBearing;
  return run.res.snacks - (owed ? balance.hunger.towRations * run.stats.hungerMul : 0);
}

/** The certified ace gain of a node, or the estimate of 07-economy §6 while it is unknown. */
function aceGain(
  map: GalaxyMap,
  node: MapNode,
  aceGainOf: AceGainOf,
  balance: BalanceConfig,
): number {
  const dwPar = map.parW[node.layer + 1]! - map.parW[node.layer]!;
  return aceGainOf(node.id) ?? balance.par.aceFactor * dwPar * node.boostFactor;
}

/** Snacks after one Transit entered at `w`: par income up to the pantry size, less the time spent. */
function afterStage(run: Flyer, snacks: number, w: number, balance: BalanceConfig): number {
  const { maxSnacks, hungerMul } = run.stats;
  // The longest an ace line may take, so the estimate is never better than what the solver certifies.
  const seconds = balance.par.aceMaxSeconds;
  const eaten = balance.hunger.transitRationsPerSecond * seconds * hungerMul;
  return Math.min(maxSnacks, snacks + balance.par.parSnackIncome) - eaten / cosh(w);
}

/** Rations for the cheapest leg out of a node. Infinite when there is none. */
function cheapestLeg(run: Flyer, map: GalaxyMap, nodeId: number, w: number): number {
  let cheapest = Number.POSITIVE_INFINITY;
  for (const e of map.edges) {
    if (e.from !== nodeId) continue;
    cheapest = Math.min(cheapest, legRations(e.legLy, w, map.tauStarYears, run.stats.hungerMul));
  }
  return cheapest;
}

/**
 * What a kiosk makes sure its guest leaves with: the cheapest onward leg plus the lifeline margin. It may
 * be more than the pantry holds. Never less than `snacks`.
 */
export function withDoggyBag(
  run: Flyer,
  map: GalaxyMap,
  nodeId: number,
  snacks: number,
  w: number,
  balance: BalanceConfig,
): number {
  if (isHungerOff(run.stats)) return snacks;
  const leg = cheapestLeg(run, map, nodeId, w);
  return Number.isFinite(leg) ? Math.max(snacks, leg + balance.par.lifelineMargin) : snacks;
}

/**
 * Run the lifeline rule (`applyLifeline`) before this, so that the map already holds its lifeline.
 *
 * Next-layer nodes that even perfect flying cannot leave alive: the leg there, an ace Transit, then the
 * cheapest leg onward. Lifelines, kiosks and the finale are always open. The lifeline rule leaves one of
 * them in every doomed layer. Should it be missing, nothing is closed, because a map without a choice
 * would freeze the run.
 */
export function closedNodes(
  run: Pick<RunState, 'w' | 'res' | 'nodeId' | 'stats' | 'exitBearing'>,
  map: GalaxyMap,
  aceGainOf: AceGainOf,
  balance: BalanceConfig,
): number[] {
  if (isHungerOff(run.stats)) return [];
  const held = afterOwedTow(run, balance);
  const routes = map.edges.filter((e) => e.from === run.nodeId);
  const closed = routes.filter((e) => {
    const node = map.nodes.find((n) => n.id === e.to)!;
    if (node.lifeline || node.archetype === 'outpost') return false;
    if (node.layer === map.layers.length - 1) return false;
    const arriving = held - legRations(e.legLy, run.w, map.tauStarYears, run.stats.hungerMul);
    if (arriving <= 0) return true;
    const limit = stageMaxW(node.layer, map, balance);
    const w = Math.min(limit, run.w + aceGain(map, node, aceGainOf, balance));
    return afterStage(run, arriving, run.w, balance) - cheapestLeg(run, map, node.id, w) <= 0;
  });
  return closed.length === routes.length ? [] : closed.map((e) => e.to);
}

/**
 * The lowest snack level on the rest of the trip when the ship, about to enter `fromNode`, gains the ace
 * amount everywhere on the best route to the finale. The level now is not counted, because no choice can
 * change it. It is the answer only at the finale, where no legs are left. A dead end gives -Infinity.
 *
 * With hunger off nobody can starve, so the margin of every finished route is Infinity.
 *
 * A tow still owed for a bad exit bearing is taken off first. `beginCruise` settles it, so it is never
 * counted twice.
 *
 * Speed gained early and snacks saved early are both worth something later, so each node keeps every
 * partial route that no other one beats, layer by layer.
 */
export function aceMargin(
  run: Pick<RunState, 'w' | 'res' | 'layer' | 'stats'> & { exitBearing?: number },
  map: GalaxyMap,
  fromNode: number,
  aceGainOf: AceGainOf,
  balance: BalanceConfig,
): { margin: number; bestRoute: number[] } {
  const { hungerMul } = run.stats;
  const snacks = afterOwedTow(run, balance);
  const nodes = new Map(map.nodes.map((n) => [n.id, n]));
  const lastLayer = map.layers.length - 1;
  const from = nodes.get(fromNode);
  if (!from) throw new Error(`run.aceMargin: the map has no node ${fromNode}`);
  if (from.layer === lastLayer) {
    return {
      margin: isHungerOff(run.stats) ? Number.POSITIVE_INFINITY : snacks,
      bestRoute: [fromNode],
    };
  }

  const partials = new Map<number, PartialRoute[]>([
    [fromNode, [{ w: run.w, snacks, low: Infinity, node: fromNode, prev: null }]],
  ]);
  for (let layer = from.layer; layer < lastLayer; layer++) {
    const limit = stageMaxW(layer, map, balance);
    for (const id of map.layers[layer]!) {
      const here = partials.get(id);
      if (!here) continue;
      const gain = aceGain(map, nodes.get(id)!, aceGainOf, balance);
      const edges = map.edges.filter((e) => e.from === id);
      for (const p of here) {
        const w = Math.min(limit, p.w + gain);
        const fed = afterStage(run, p.snacks, p.w, balance);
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
    ? {
        margin: isHungerOff(run.stats) ? Number.POSITIVE_INFINITY : best.low,
        bestRoute: routeOf(best),
      }
    : { margin: Number.NEGATIVE_INFINITY, bestRoute: [] };
}

export function lifelineNeeded(margin: number, balance: BalanceConfig): boolean {
  return margin < balance.par.lifelineMargin;
}
