/** The par curve and the hunger equation (07-economy §2). */
import type { BalanceConfig } from '@/contracts/balance';
import type { GalaxyMap } from '@/contracts/galaxy';
import type { RunLength } from '@/contracts/run';
import { START_RADIUS_LY } from '@/contracts/units';
import { sinh } from '@/core/dmath';

/** Layers after the disk: Central Molecular Zone, nuclear cluster, Sgr A*. */
const CORE_LAYERS = 3;

export interface LegTable {
  /** Length of leg k, which joins layer k to layer k + 1. One shorter than the layer list. */
  legLy: number[];
  /** Years of ship time that one ration covers. */
  tauStarYears: number;
  /** Distance to Sgr A* at each layer. */
  radiusLy: number[];
}

export function layerCount(length: RunLength, balance: BalanceConfig): number {
  const { diskLayers, diskLayersSnack } = balance.run;
  return (length === 'snack' ? diskLayersSnack : diskLayers) + CORE_LAYERS;
}

/** Par rapidity on arrival at `layer`. */
export function parW(layer: number, layers: number, balance: BalanceConfig): number {
  const { startW, endParW } = balance.run;
  return startW + ((endParW - startW) * layer) / (layers - 1);
}

/**
 * Where a run with `diskLegs` disk legs starts. A short run starts closer in, at the radius where a full
 * run would have the same number of disk legs left.
 */
function startRadius(diskLegs: number, balance: BalanceConfig): number {
  const skipped = balance.run.diskLayers - diskLegs;
  if (skipped <= 0) return START_RADIUS_LY;
  return legTable(layerCount('full', balance), balance).radiusLy[skipped]!;
}

/** Disk legs are sized so that each costs exactly one ration at par, whatever the run length. */
export function legTable(layers: number, balance: BalanceConfig): LegTable {
  const { cmzRadiusLy, nscRadiusLy } = balance.run;
  const diskLegs = layers - CORE_LAYERS;
  const parSinh = Array.from({ length: diskLegs }, (_, k) => sinh(parW(k + 1, layers, balance)));
  const startLy = startRadius(diskLegs, balance);
  const tauStarYears = (startLy - cmzRadiusLy) / parSinh.reduce((sum, v) => sum + v, 0);
  const diskLy = parSinh.map((v) => tauStarYears * v);

  const radiusLy: number[] = [];
  let radius = startLy;
  for (const ly of diskLy) {
    radiusLy.push(radius);
    radius -= ly;
  }
  // The core radii are given, so take them as they are and not from the rounded running sum.
  radiusLy.push(cmzRadiusLy, nscRadiusLy, 0);
  return { legLy: [...diskLy, cmzRadiusLy - nscRadiusLy, nscRadiusLy], tauStarYears, radiusLy };
}

/** Rations eaten on a leg flown at constant rapidity `w`. */
export function legRations(
  legLy: number,
  w: number,
  tauStarYears: number,
  hungerMul: number,
): number {
  return (hungerMul * legLy) / (tauStarYears * sinh(w));
}

/**
 * The redline (07-economy, point 9a): the highest rapidity reachable in a system of `layer` and on the leg
 * after it. The HUD shows it as `limitW`. Gains beyond it still count for the medal. No leg follows the finale, so only the ship's own maximum holds there.
 */
export function stageMaxW(layer: number, map: GalaxyMap, balance: BalanceConfig): number {
  const parOut = map.parW[layer + 1];
  const { maxW } = balance.run;
  return parOut === undefined ? maxW : Math.min(maxW, parOut + balance.par.leadCap);
}
