import type { BalanceConfig } from '@/contracts/balance';
import type { GalaxyMap, MapNode } from '@/contracts/galaxy';
import type { RunState } from '@/contracts/run';
import { outEdges } from './generate';
import { type AceGainOf, aceMargin, estimatedAceGain, flyStage, legRations } from './run-math';
import { ARCHETYPE_TABLE, previewOf, REGION_BOOSTER } from './tables';

const TUNING = {
  maxBoostFactor: 3,
  boostStepsPerUnit: 20,
  rationStep: 0.25,
};

export interface LifelineResult {
  /** True when a map node was altered by this call. */
  changed: boolean;
  /**
   * The lifeline this ship still needs. Null when none is needed or possible, and also once a boost
   * already on the map has restored the margin. `MapNode.lifeline` is the flag to draw from.
   */
  nodeId: number | null;
  kind: 'boost' | 'rations' | null;
  /** Rations the kiosk hands out on docking. Set it for that node, do not add it up. 0 for a boost lifeline. */
  rations: number;
}

const NONE: LifelineResult = { changed: false, nodeId: null, kind: null, rations: 0 };

/**
 * Keeps the run winnable (07-economy §6). Call it whenever the player is about to choose a destination,
 * so that it sees how the last system really went. Only nodes of the next layer can change.
 *
 * With hunger switched off nobody can starve, so nothing changes.
 *
 * `aceGainOf` values cached for a node are stale once that node has changed.
 */
export function applyLifeline(
  map: GalaxyMap,
  run: RunState,
  balance: BalanceConfig,
  aceGainOf: AceGainOf,
): LifelineResult {
  // Nobody can starve while hunger is off.
  if (run.stats.hungerMul === 0) return NONE;
  const here = map.nodes[run.nodeId]!;
  const routes = outEdges(map, here.id);
  const reachable = routes.map((edge) => map.nodes[edge.to]!);
  if (reachable.every((node) => node.archetype === 'sgrA')) return NONE;

  // The current system still has speed and snacks to give unless it is already in the history.
  const flown = run.history.at(-1)?.nodeId === here.id;
  const hereGain =
    aceGainOf(here.id) ?? estimatedAceGain(map, here.layer, here.boostFactor, balance);
  // A bad exit bearing is paid for at the start of the next leg, so the snacks still include that tow.
  const owesTow = flown && Math.abs(run.exitBearing) > balance.run.maxExitBearing;
  const tow = owesTow ? balance.hunger.towRations * run.stats.hungerMul : 0;
  const ship = { w: run.w, snacks: run.res.snacks - tow };
  const leaving = flown ? ship : flyStage(ship, hereGain, run.stats, balance);
  const leg = legRations(routes[0]!.legLy, leaving.w, map.tauStarYears, run.stats.hungerMul);
  const arriving = leaving.snacks - leg;

  /** Lowest snack level from docking or entering `node` with `snacks` onward. */
  const marginVia = (node: MapNode, snacks: number, gainOf: AceGainOf): number => {
    const ahead = { w: leaving.w, res: { snacks }, stats: run.stats };
    return Math.min(snacks, aceMargin(ahead, map, node.id, gainOf, balance).margin);
  };
  const enough = (margin: number): boolean => margin >= balance.par.lifelineMargin;

  if (reachable.some((node) => enough(marginVia(node, arriving, aceGainOf)))) return NONE;

  const systems = reachable.filter((node) => node.archetype !== 'outpost');
  const target =
    reachable.find((node) => node.lifeline) ??
    (systems.length > 0 ? systems : reachable).reduce((a, b) =>
      b.boostFactor < a.boostFactor ? b : a,
    );
  const withGain =
    (gain: number): AceGainOf =>
    (id) =>
      id === target.id ? gain : aceGainOf(id);

  const canBoost = target.archetype !== 'outpost';
  const booster = target.lifeline ? target.archetype : REGION_BOOSTER[target.region];
  const boostPlan = { factor: 0, margin: Number.NEGATIVE_INFINITY };
  if (canBoost) {
    const start = Math.max(ARCHETYPE_TABLE[booster].boostFactor, target.boostFactor);
    const steps = TUNING.boostStepsPerUnit;
    for (let i = Math.round(start * steps); i <= TUNING.maxBoostFactor * steps; i++) {
      boostPlan.factor = i / steps;
      const gain = estimatedAceGain(map, target.layer, boostPlan.factor, balance);
      boostPlan.margin = marginVia(target, arriving, withGain(gain));
      if (enough(boostPlan.margin)) break;
    }
  }

  const rationPlan = { rations: 0, margin: Number.NEGATIVE_INFINITY };
  if (!enough(boostPlan.margin)) {
    const onArrival = Math.max(0, arriving);
    while (onArrival + rationPlan.rations < run.stats.maxSnacks && !enough(rationPlan.margin)) {
      rationPlan.rations += TUNING.rationStep;
      const stocked = Math.min(run.stats.maxSnacks, onArrival + rationPlan.rations);
      // A kiosk may hold no pickups, so its sizing must not count on the income of an ordinary system.
      const ahead = { w: leaving.w, res: { snacks: stocked - balance.par.parSnackIncome } };
      const gainOf = withGain(0);
      const later = aceMargin({ ...ahead, stats: run.stats }, map, target.id, gainOf, balance);
      rationPlan.margin = Math.min(stocked, later.margin);
    }
  }

  // When neither lasts the whole trip, a later lifeline can still help, so the boost only has to get
  // past the target's own leg. If it cannot, the run logic would close that route (07-economy §6). A
  // kiosk stays open and tops the crew up for the next leg.
  const boostGain = estimatedAceGain(map, target.layer, boostPlan.factor, balance);
  const boosted = flyStage({ w: leaving.w, snacks: arriving }, boostGain, run.stats, balance);
  const nextLegLy = outEdges(map, target.id)[0]!.legLy;
  const nextLeg = legRations(nextLegLy, boosted.w, map.tauStarYears, run.stats.hungerMul);
  const boostStaysOpen = canBoost && arriving >= 0 && boosted.snacks >= nextLeg;
  const useBoost = enough(boostPlan.margin) || (boostStaysOpen && !enough(rationPlan.margin));
  const archetype = useBoost ? booster : 'outpost';
  const boostFactor = useBoost ? boostPlan.factor : 0;
  const changed =
    !target.lifeline || target.archetype !== archetype || target.boostFactor !== boostFactor;
  target.archetype = archetype;
  target.boostFactor = boostFactor;
  target.preview = previewOf(archetype, boostFactor);
  target.lifeline = true;
  return {
    changed,
    nodeId: target.id,
    kind: useBoost ? 'boost' : 'rations',
    rations: useBoost ? 0 : rationPlan.rations,
  };
}
