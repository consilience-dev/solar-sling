/**
 * Local stand-in for src/sim/run (item E1): par curve, leg table and ace margin, 07-economy §2 and §6.
 * Signatures match E1's, so this file goes away once E1 lands.
 */
import type { BalanceConfig } from '@/contracts/balance';
import type { GalaxyMap } from '@/contracts/galaxy';
import type { RunLength, RunState } from '@/contracts/run';
import { START_RADIUS_LY } from '@/contracts/units';
import { cosh, sinh } from '@/core/dmath';

const TUNING = {
  /** System seconds a stage is assumed to take. 03-transit-spec §1 gives 30 to 90. */
  nominalTransitSeconds: 60,
};

/** Layers after the disk: Central Molecular Zone, nuclear cluster, Sgr A*. */
const CORE_LAYERS = 3;

export function layerCount(length: RunLength, balance: BalanceConfig): number {
  const { diskLayers, diskLayersSnack } = balance.run;
  return (length === 'snack' ? diskLayersSnack : diskLayers) + CORE_LAYERS;
}

export function parW(layer: number, layers: number, balance: BalanceConfig): number {
  const { startW, endParW } = balance.run;
  return startW + ((endParW - startW) * layer) / (layers - 1);
}

export interface LegTable {
  legLy: number[];
  tauStarYears: number;
  /** Per layer; the last entry is 0. */
  radiusLy: number[];
}

/**
 * A run shorter than the full one starts at the radius the full run has with the same number of disk
 * layers to go. Its legs are sized on its own par curve, so each disk leg still costs one ration at par.
 */
export function legTable(layers: number, balance: BalanceConfig): LegTable {
  const { diskLayers, cmzRadiusLy, nscRadiusLy } = balance.run;
  const disk = layers - CORE_LAYERS;
  const skipped = diskLayers - disk;
  const startLy =
    skipped > 0 ? legTable(diskLayers + CORE_LAYERS, balance).radiusLy[skipped]! : START_RADIUS_LY;

  const parSinh = Array.from({ length: disk }, (_, k) => sinh(parW(k + 1, layers, balance)));
  const tauStarYears = (startLy - cmzRadiusLy) / parSinh.reduce((sum, s) => sum + s, 0);
  const legLy = parSinh.map((s) => tauStarYears * s);
  const radiusLy: number[] = [];
  let radius = startLy;
  for (const leg of legLy) {
    radiusLy.push(radius);
    radius -= leg;
  }
  // The core radii are exact, not what is left after subtracting rounded legs.
  radiusLy.push(cmzRadiusLy, nscRadiusLy, 0);
  legLy.push(cmzRadiusLy - nscRadiusLy, nscRadiusLy);
  return { legLy, tauStarYears, radiusLy };
}

export function legRations(
  legLy: number,
  w: number,
  tauStarYears: number,
  hungerMul: number,
): number {
  return (hungerMul * legLy) / (tauStarYears * sinh(w));
}

export type AceGainOf = (nodeId: number) => number | null;
export type MarginState = {
  w: number;
  res: Pick<RunState['res'], 'snacks'>;
  stats: Pick<RunState['stats'], 'hungerMul' | 'maxSnacks'>;
};

/** Rapidity the ace estimate credits for one system when no certificate is known. */
export function estimatedAceGain(
  map: GalaxyMap,
  layer: number,
  boostFactor: number,
  balance: BalanceConfig,
): number {
  const dwPar = (map.parW[layer + 1] ?? map.parW[layer]!) - map.parW[layer]!;
  return balance.par.aceFactor * dwPar * boostFactor;
}

/** Speed and snacks on leaving a system flown for `gain`, with par snack income. */
export function flyStage(
  ship: { w: number; snacks: number },
  gain: number,
  stats: MarginState['stats'],
  balance: BalanceConfig,
): { w: number; snacks: number } {
  const eaten =
    (stats.hungerMul * balance.hunger.transitRationsPerSecond * TUNING.nominalTransitSeconds) /
    cosh(ship.w);
  return {
    w: Math.min(balance.run.maxW, ship.w + gain),
    snacks: Math.min(stats.maxSnacks, ship.snacks + balance.par.parSnackIncome) - eaten,
  };
}

interface Label {
  w: number;
  snacks: number;
  /** Lowest snack level so far on this route. */
  low: number;
  node: number;
  before: Label | null;
}

const dominates = (a: Label, b: Label): boolean =>
  a.w >= b.w && a.snacks >= b.snacks && a.low >= b.low;

/**
 * Lowest snack level after any remaining leg on the best route from entering `fromNode` to the finale,
 * flying every system at its ace gain. The current level is left out, except at the finale. Exact: keeps every route that is not beaten on speed, snacks and lowest level at once.
 */
export function aceMargin(
  run: MarginState,
  map: GalaxyMap,
  fromNode: number,
  aceGainOf: AceGainOf,
  balance: BalanceConfig,
): { margin: number; bestRoute: number[] } {
  const { hungerMul } = run.stats;
  const { snacks } = run.res;
  if (map.nodes[fromNode]!.layer === map.layers.length - 1) {
    return { margin: snacks, bestRoute: [fromNode] };
  }
  const labels = new Map<number, Label[]>([
    [fromNode, [{ w: run.w, snacks, low: Number.POSITIVE_INFINITY, node: fromNode, before: null }]],
  ]);
  const firstLayer = map.nodes[fromNode]!.layer;
  const lastLayer = map.layers.length - 1;
  const layerOf = (nodeId: number): number => map.nodes[nodeId]!.layer;
  for (const edge of [...map.edges].sort((a, b) => layerOf(a.from) - layerOf(b.from))) {
    const from = map.nodes[edge.from]!;
    if (from.layer < firstLayer) continue;
    const gain = aceGainOf(from.id) ?? estimatedAceGain(map, from.layer, from.boostFactor, balance);
    for (const label of labels.get(from.id) ?? []) {
      const after = flyStage(label, gain, run.stats, balance);
      const w = after.w;
      const left = after.snacks - legRations(edge.legLy, w, map.tauStarYears, hungerMul);
      const next: Label = {
        w,
        snacks: left,
        low: Math.min(label.low, left),
        node: edge.to,
        before: label,
      };
      const rivals = labels.get(edge.to) ?? [];
      if (rivals.some((r) => dominates(r, next))) continue;
      labels.set(edge.to, [...rivals.filter((r) => !dominates(next, r)), next]);
    }
  }

  let best: Label | null = null;
  for (const id of map.layers[lastLayer]!) {
    for (const label of labels.get(id) ?? []) if (!best || label.low > best.low) best = label;
  }
  const bestRoute: number[] = [];
  for (let at = best; at; at = at.before) bestRoute.unshift(at.node);
  return { margin: best ? best.low : Number.NEGATIVE_INFINITY, bestRoute };
}
