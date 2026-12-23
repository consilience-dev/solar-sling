/**
 * The run's state machine.
 *
 *   transit (home) → upgrade → map → cruise → transit → upgrade → map → … → cruise → finale → ended
 *
 * Every function checks the phase first and throws when the app calls it out of turn.
 */
import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseResult, CruiseStart, LegSpec } from '@/contracts/cruise';
import type { GalaxyMap, MapEdge, MapNode } from '@/contracts/galaxy';
import {
  type ResourceKind,
  type RunConfig,
  type RunState,
  type RunStatus,
  type StageResult,
  UPGRADE_IDS,
  type UpgradeId,
} from '@/contracts/run';
import type { SystemSpec } from '@/contracts/system';
import type { TransitEntry, TransitResult } from '@/contracts/transit';
import { atan2, clamp } from '@/core/dmath';
import { requirePhase, requireSpec } from './guards';
import { layerCount, legTable, stageMaxW } from './legs';
import { withDoggyBag } from './margin';
import { earnedRapidity, finaleStars, legStars, medalFor, payMedal, wasTowedIn } from './medals';
import { openShop } from './offers';
import { PERK_TUNING } from './perks';
import { legScore, stageScore, winScore } from './score';
import { clampResources, grantResources, isHungerOff, shipStats } from './stats';

const TUNING = {
  /** Boost charges on entering a system, as a share of the maximum, when the balance does not say. */
  boostRefillSystem: 1,
  /** Boost charges on entering a flight, when the balance does not say. */
  boostRefillFlight: 1,
  /** Entry quality from which the player picks the lane (04-cruise §4). */
  laneChoiceQuality: 0.6,
  /** Missed passes of the diner after which its tow truck brings the ship in. */
  finalePasses: 5,
};

/** Id of the home system in every galaxy map. */
const HOME_NODE = 0;

function nodeOf(map: GalaxyMap, id: number): MapNode {
  const node = map.nodes.find((n) => n.id === id);
  if (!node) throw new Error(`run: the map has no node ${id}`);
  return node;
}

function edgeTo(run: RunState, map: GalaxyMap, to: number): MapEdge | undefined {
  return map.edges.find((e) => e.from === run.nodeId && e.to === to);
}

function setRapidity(run: RunState, w: number, balance: BalanceConfig): void {
  if (!Number.isFinite(w)) throw new Error(`run: rapidity is ${w}`);
  run.w = clamp(w, balance.run.minW, balance.run.maxW);
  run.maxW = Math.max(run.maxW, run.w);
}

function endRun(run: RunState, status: RunStatus): void {
  run.status = status;
  run.phase = 'ended';
  run.offer = null;
}

/**
 * Settles an empty pantry the way the difficulty says: nothing happens, it costs a hull pip, or the run
 * ends unless leftovers turn up. Returns true when the crew can go on.
 */
function survivesHunger(run: RunState, balance: BalanceConfig): boolean {
  if (isHungerOff(run.stats) || run.res.snacks > 0) return true;
  if (balance.difficulty[run.config.difficulty].starve === 'hull') {
    run.res.hull = Math.max(0, run.res.hull - 1);
    grantResources(run.res, { snacks: balance.hunger.starveRefill }, run.stats);
    if (run.res.hull > 0) return true;
    endRun(run, 'destroyed');
    return false;
  }
  if (run.perks.includes('leftovers') && !run.usedPerks.includes('leftovers')) {
    run.usedPerks.push('leftovers');
    grantResources(run.res, { snacks: PERK_TUNING.leftoversRations }, run.stats);
    return true;
  }
  endRun(run, 'starved');
  return false;
}

/** The extra helping of the `gourmet` perk on snacks collected in either mode. */
function applyGourmet(run: RunState, collected: Partial<Record<ResourceKind, number>>): void {
  if (!run.perks.includes('gourmet')) return;
  grantResources(
    run.res,
    { snacks: PERK_TUNING.gourmetBonus * (collected.snacks ?? 0) },
    run.stats,
  );
}

/** Food heals: spends snacks on missing hull pips at the end of a stage. */
function eatForRepairs(run: RunState, balance: BalanceConfig): void {
  const { snackHeal } = balance.hunger;
  if (snackHeal <= 0) return;
  // Second Helping adds pips to every meal.
  const pips = 1 + (run.stats.mods?.heal2 ?? 0);
  while (run.res.hull < run.stats.maxHull && run.res.snacks >= snackHeal) {
    run.res.snacks -= snackHeal;
    grantResources(run.res, { hull: pips }, run.stats);
  }
}

/** A tow costs rations, and a hull pip unless it is the last one. Returns true when the crew survives it. */
function chargeTow(run: RunState, balance: BalanceConfig): boolean {
  const cost = balance.hunger.towRations * run.stats.hungerMul;
  run.res.snacks = Math.max(0, run.res.snacks - cost);
  dentHull(run);
  return survivesHunger(run, balance);
}

/** The hull damage of a tow. It never takes the last pip. */
function dentHull(run: RunState): void {
  if (run.res.hull > 1) run.res.hull -= 1;
}

export function createRun(config: RunConfig, balance: BalanceConfig): RunState {
  const upgrades = Object.fromEntries(UPGRADE_IDS.map((id) => [id, 0])) as Record<
    UpgradeId,
    number
  >;
  const stats = shipStats(upgrades, [], config.difficulty, balance);
  const { start, startW } = balance.run;
  const mode = balance.difficulty[config.difficulty];
  const res = clampResources(
    { ...start, snacks: start.snacks + mode.startSnacksBonus, hull: start.hull + mode.hullBonus },
    stats,
  );
  return {
    config: { ...config },
    status: 'active',
    phase: 'transit',
    layer: 0,
    nodeId: HOME_NODE,
    targetNodeId: -1,
    w: startW,
    maxW: startW,
    res,
    upgrades,
    perks: [],
    usedPerks: [],
    stars: 0,
    stats,
    shipYears: 0,
    galaxyYears: 0,
    distanceLy: legTable(layerCount(config.length, balance), balance).radiusLy[0]!,
    exitBearing: 0,
    // Nobody misses the approach to their own home, so the first stage offers the lane choice.
    entryQuality: 1,
    score: 0,
    history: [],
    offer: null,
  };
}

export function canTravel(run: RunState, map: GalaxyMap, toNode: number): boolean {
  return run.phase === 'map' && edgeTo(run, map, toNode) !== undefined;
}

/** `closed` is the answer of `closedNodes`: routes the navigator refuses (07-economy §6). */
export function chooseDestination(
  run: RunState,
  map: GalaxyMap,
  toNode: number,
  closed: readonly number[] = [],
): void {
  requirePhase(run, 'chooseDestination', 'map');
  if (!canTravel(run, map, toNode)) {
    throw new Error(`run.chooseDestination: no route from node ${run.nodeId} to node ${toNode}`);
  }
  if (closed.includes(toNode)) {
    throw new Error(`run.chooseDestination: node ${toNode} is closed, the crew would starve there`);
  }
  run.targetNodeId = toNode;
}

/**
 * Starts the leg to the chosen destination. A tow can eat the last snacks: check `run.status` before
 * flying, because the phase is then `ended`. A towed ship starts aimed at its destination. That needs the
 * course `leg`, because the destinations there stand further apart than the routes on the map. Without it
 * the route's bearing has to do.
 */
export function beginCruise(
  run: RunState,
  map: GalaxyMap,
  balance: BalanceConfig,
  leg?: Pick<LegSpec, 'destinations' | 'length'>,
): { start: CruiseStart; towed: boolean } {
  requirePhase(run, 'beginCruise', 'map');
  const route = edgeTo(run, map, run.targetNodeId);
  if (!route) {
    throw new Error('run.beginCruise: choose a destination first');
  }
  const towed = Math.abs(run.exitBearing) > balance.run.maxExitBearing;
  run.phase = 'cruise';
  if (towed) {
    // Left pointing sideways, the ship would miss its destination and be towed twice.
    const goal = leg?.destinations.find((d) => d.nodeId === run.targetNodeId);
    run.exitBearing = leg && goal ? atan2(goal.x, leg.length) : route.bearing;
    chargeTow(run, balance);
  }
  refillBoost(run, balance.run.boostRefillFlight ?? TUNING.boostRefillFlight);
  return { start: { bearing: run.exitBearing, w: run.w, targetNode: run.targetNodeId }, towed };
}

export function applyCruiseResult(
  run: RunState,
  map: GalaxyMap,
  result: CruiseResult,
  balance: BalanceConfig,
): void {
  requirePhase(run, 'applyCruiseResult', 'cruise');
  const arrived = result.outcome === 'arrived';
  if (arrived && !edgeTo(run, map, result.nodeId)) {
    throw new Error(`run.applyCruiseResult: no route from node ${run.nodeId} to ${result.nodeId}`);
  }
  run.res = clampResources(result.res, run.stats, run.res.snacks);
  setRapidity(run, result.w, balance);
  run.shipYears += result.shipYears;
  run.galaxyYears += result.galaxyYears;
  run.score += legScore(result, balance);

  if (result.outcome === 'destroyed' || run.res.hull <= 0) {
    endRun(run, 'destroyed');
    return;
  }
  if (!arrived && !isHungerOff(run.stats)) run.res.snacks = 0;
  if (!survivesHunger(run, balance)) return;
  applyGourmet(run, result.collected);
  // The sim has charged the rations of a missed approach. The hull is damaged here.
  if (arrived && result.towed) dentHull(run);
  eatForRepairs(run, balance);

  if (arrived) run.stars = (run.stars ?? 0) + legStars(result);

  // Leftovers found mid-leg carry the ship to where it was heading, without the approach bonus.
  const node = nodeOf(map, arrived ? result.nodeId : run.targetNodeId);
  const lastLayer = map.layers.length - 1;
  run.nodeId = node.id;
  run.layer = node.layer;
  run.targetNodeId = -1;
  run.entryQuality = arrived ? clamp(result.entryQuality, 0, 1) : 0;
  run.distanceLy = legTable(map.layers.length, balance).radiusLy[node.layer]!;
  run.phase = node.layer === lastLayer ? 'finale' : 'transit';
}

/**
 * The balance to hand to the Transit sim of the current system and to the Cruise sim of the leg after it,
 * with the difficulty's hunger rule and the redline of the layer.
 */
export function stageBalance(run: RunState, map: GalaxyMap, balance: BalanceConfig): BalanceConfig {
  const { starve } = balance.difficulty[run.config.difficulty];
  return {
    ...balance,
    hunger: { ...balance.hunger, starveMode: starve },
    run: { ...balance.run, maxW: stageMaxW(run.layer, map, balance) },
  };
}

export function laneChoiceAllowed(run: RunState): boolean {
  return run.entryQuality >= TUNING.laneChoiceQuality || run.perks.includes('scanner');
}

/** Rapidity on crossing the rim. Derived and not stored, so asking twice cannot add the tailwind twice. */
export function entryRapidity(run: RunState, balance: BalanceConfig): number {
  const tailwind = run.perks.includes('tailwind') ? PERK_TUNING.tailwindDw : 0;
  return Math.min(balance.run.maxW, run.w + tailwind);
}

/** Every stage starts with some boosts in hand, so spending them in the last one is never a mistake. */
function refillBoost(run: RunState, least: number): void {
  run.res.boost = Math.max(run.res.boost, Math.min(least, run.stats.maxBoost));
}

/**
 * Entry for the Transit sim. A ship without the right to choose gets the system's default lane, which is
 * `certificate.passThroughLanes[0]` (04-cruise §4), or the centre lane while there is no certificate.
 */
export function beginTransit(
  run: RunState,
  spec: SystemSpec,
  lane: number,
  balance: BalanceConfig,
  defaultLane: number = spec.entryLanes.findIndex((l) => l.label === 'centre'),
): TransitEntry {
  requirePhase(run, 'beginTransit', 'transit', 'finale');
  requireSpec(run, spec, 'beginTransit');
  const taken = laneChoiceAllowed(run) ? lane : defaultLane;
  if (!spec.entryLanes[taken]) throw new Error(`run.beginTransit: no entry lane ${taken}`);
  const share = balance.run.boostRefillSystem ?? TUNING.boostRefillSystem;
  refillBoost(run, Math.ceil(share * run.stats.maxBoost));
  return { lane: taken, w: entryRapidity(run, balance) };
}

/**
 * Books a finished stage and moves on. The next phase is
 * - `upgrade` after an ordinary system or a docked outpost,
 * - `map` after flying past an outpost without docking, because nothing was for sale,
 * - `finale` again after leaving Sgr A* without docking: a tow brings the ship back for another try. After
 *   the last one the diner's tow truck brings it in, which is a win without stars,
 * - `ended` after a win or a loss.
 */
export function applyTransitResult(
  run: RunState,
  map: GalaxyMap,
  spec: SystemSpec,
  result: TransitResult,
  dwAce: number,
  balance: BalanceConfig,
): StageResult {
  requirePhase(run, 'applyTransitResult', 'transit', 'finale');
  requireSpec(run, spec, 'applyTransitResult');
  const isFinale = run.phase === 'finale';
  const docked = result.outcome === 'docked';
  const wIn = entryRapidity(run, balance);

  run.res = clampResources(result.res, run.stats, run.res.snacks);
  setRapidity(run, result.w, balance);
  // A docked ship is sent off straight coreward.
  run.exitBearing = result.outcome === 'exited' ? result.exitBearing : 0;
  // The sim charges transitRationsPerSecond for each second aboard, and a ration is tauStarYears of ship
  // time. Seconds are used instead of rations, because there are no rations to count with hunger off.
  const yearsPerSecond = balance.hunger.transitRationsPerSecond * map.tauStarYears;
  run.shipYears += result.properSeconds * yearsPerSecond;
  run.galaxyYears += result.systemSeconds * yearsPerSecond;

  const stage: StageResult = {
    nodeId: run.nodeId,
    archetype: spec.archetype,
    wIn,
    wOut: run.w,
    dwPar: isFinale ? 0 : map.parW[run.layer + 1]! - map.parW[run.layer]!,
    dwAce,
    damageTaken: result.damageTaken,
    tethers: result.tethers,
    bestSling: result.bestSling,
    systemSeconds: result.systemSeconds,
    rationsUsed: result.rationsUsed,
    pickups: { ...result.collected },
    exitBearing: run.exitBearing,
  };
  run.history.push(stage);
  advance(run, map, spec, result, isFinale, docked, balance);

  // Flying past the diner is not a finished stage, so retries earn neither points nor stars.
  const survived = isFinale ? run.status === 'won' && docked : run.status === 'active';
  const parOut = isFinale ? null : map.parW[run.layer + 1]!;
  if (survived && isFinale) {
    stage.medal = finaleStars(
      run.history.filter((h) => h.nodeId === run.nodeId),
      map.parW[run.layer]!,
      balance,
    );
  } else if (survived && spec.archetype !== 'outpost') {
    const { boostFactor } = nodeOf(map, run.nodeId);
    // A ship that needs a tow from here did not leave under its own power.
    const towed = Math.abs(run.exitBearing) > balance.run.maxExitBearing;
    stage.medal = towed ? 0 : medalFor(earnedRapidity(result), stage.dwPar, boostFactor, balance);
    payMedal(run, stage.medal, boostFactor, balance);
  }
  run.stars = (run.stars ?? 0) + (stage.medal ?? 0);
  const towedIn = wasTowedIn(run, map);
  if (!towedIn && (!isFinale || run.status !== 'active')) {
    run.score += stageScore(stage, result, survived, parOut, balance);
  }
  if (run.status === 'won') run.score += winScore(run.res.snacks, balance);
  return stage;
}

function advance(
  run: RunState,
  map: GalaxyMap,
  spec: SystemSpec,
  result: TransitResult,
  isFinale: boolean,
  docked: boolean,
  balance: BalanceConfig,
): void {
  if (result.outcome === 'swallowed') {
    endRun(run, 'swallowed');
    return;
  }
  if (result.outcome === 'destroyed' || run.res.hull <= 0) {
    endRun(run, 'destroyed');
    return;
  }
  if (isFinale && docked) {
    applyGourmet(run, result.collected);
    endRun(run, 'won');
    return;
  }
  applyGourmet(run, result.collected);
  if (result.outcome === 'starved' && !isHungerOff(run.stats)) run.res.snacks = 0;
  if (docked && spec.archetype === 'outpost') {
    run.res.snacks = withDoggyBag(run, map, run.nodeId, run.res.snacks, run.w, balance);
  }
  if (!survivesHunger(run, balance)) return;
  if (isFinale) {
    const passes = run.history.filter((h) => h.nodeId === run.nodeId);
    if (passes.length < TUNING.finalePasses) {
      chargeTow(run, balance);
      return;
    }
    // A stage with a medal of 0 at the diner is what tells this arrival from a docking.
    passes.at(-1)!.medal = 0;
    endRun(run, 'won');
    return;
  }
  eatForRepairs(run, balance);
  if (result.damageTaken === 0 && run.perks.includes('tipJar')) {
    run.res.scrap += PERK_TUNING.tipJarScrap;
  }

  if (spec.archetype !== 'outpost') {
    run.phase = 'upgrade';
  } else if (docked) {
    run.phase = 'upgrade';
    openShop(run, balance);
  } else {
    run.phase = 'map';
  }
}
