import {
  ARCHETYPE_IDS,
  type BalanceConfig,
  type Difficulty,
  type GalaxyMap,
  type ReasonId,
  type RunConfig,
  type RunLength,
  type RunPhase,
  type RunState,
} from '@/contracts';
import { hashString } from '@/core';
import { run as runLogic } from '@/sim';
import type { SlotDef } from '../persist';
import { fillFrom, isRecord, oneOf } from '../persist/shape';
import { runRules } from '../rules';

const TUNING = {
  /** Snacks that the tow for leaving a stage never takes, about one leg at par. */
  towSparesRations: 1,
};

export const DIFFICULTIES: readonly Difficulty[] = ['appetizer', 'main', 'spicy'];
export const LENGTHS: readonly RunLength[] = ['snack', 'full'];
export const REASON_IDS: readonly ReasonId[] = ['hungry', 'delivery', 'reservation', 'dateNight'];

/** Phases a run can wait in. A flight is saved as the `map` phase with its destination chosen. */
const RESTING: readonly RunPhase[] = ['map', 'transit', 'upgrade', 'finale'];

const STAGE_NUMBERS = [
  'nodeId',
  'wIn',
  'wOut',
  'dwPar',
  'dwAce',
  'damageTaken',
  'tethers',
  'bestSling',
  'systemSeconds',
  'rationsUsed',
  'exitBearing',
] as const;

export interface SavedRun {
  /** The run as it was when the current stage began. */
  run: RunState;
  /** True once the player is flying, so going back to the start costs a tow. */
  inFlight: boolean;
  /** A repeat of today's daily run, which does not count for the day. */
  practice: boolean;
  /** A short run, see `runRules`. */
  short: boolean;
  /** `rulesOf` the balance it was flown under. */
  rules: number;
}

/**
 * Marks the numbers of the game. A run carries ship stats, stars and prices worked out from them, so one
 * from before a change is dropped instead of going on under mixed rules.
 */
export const rulesOf = (balance: BalanceConfig): number => hashString(JSON.stringify(balance));

export const canSave = (run: RunState): boolean =>
  run.status === 'active' && RESTING.includes(run.phase);

export const runSlot = (balance: BalanceConfig): SlotDef<SavedRun | null> => ({
  key: 'run',
  version: 1,
  migrations: {},
  fallback: () => null,
  parse(data) {
    if (data === null) return null;
    if (!isRecord(data)) return undefined;
    const short = data.short === true;
    const own = runRules(balance, short);
    if (data.rules !== rulesOf(own)) return undefined;
    const run = parseRun(data.run, own);
    if (!run) return undefined;
    const { inFlight, practice, rules } = data;
    return { run, inFlight: inFlight === true, practice: practice === true, short, rules };
  },
});

/** A half-repaired run would crash later, so anything doubtful drops the whole run. */
function parseRun(data: unknown, balance: BalanceConfig): RunState | undefined {
  const config = isRecord(data) ? parseConfig(data.config) : undefined;
  if (!config) return undefined;
  const run = fillFrom(runLogic.createRun(config, balance), data);
  const isSound =
    run !== undefined &&
    canSave(run) &&
    run.res.hull > 0 &&
    (run.res.snacks > 0 || run.stats.hungerMul === 0) &&
    run.history.every(isStage) &&
    run.perks.every((id) => typeof id === 'string' && id in runLogic.PERKS) &&
    isOffer(run.offer);
  return isSound ? run : undefined;
}

function parseConfig(data: unknown): RunConfig | undefined {
  if (!isRecord(data)) return undefined;
  const { seed, daily } = data;
  const difficulty = oneOf(data.difficulty, DIFFICULTIES, null);
  const length = oneOf(data.length, LENGTHS, null);
  const reason = oneOf(data.reason, REASON_IDS, null);
  if (typeof seed !== 'number' || !difficulty || !length || !reason) return undefined;
  if (daily !== null && typeof daily !== 'string') return undefined;
  return { seed, difficulty, length, reason, daily };
}

const isStage = (stage: unknown): boolean =>
  isRecord(stage) &&
  STAGE_NUMBERS.every((key) => typeof stage[key] === 'number') &&
  ARCHETYPE_IDS.some((id) => id === stage.archetype) &&
  isRecord(stage.pickups);

const isOffer = (offer: unknown): boolean =>
  offer === null ||
  (isRecord(offer) &&
    Array.isArray(offer.cards) &&
    offer.cards.every(
      (card) =>
        isRecord(card) &&
        typeof card.id === 'string' &&
        typeof card.level === 'number' &&
        isRecord(card.cost) &&
        typeof card.cost.scrap === 'number' &&
        typeof card.cost.exotic === 'number',
    ));

/**
 * Whether `map` is the one the run was flown on. Maps are made again from the seed, so a save from
 * before a change to the generator may no longer fit.
 */
export function fitsMap(run: RunState, map: GalaxyMap): boolean {
  const node = (id: number) => map.nodes.find((n) => n.id === id);
  return (
    node(run.nodeId)?.layer === run.layer &&
    (run.targetNodeId < 0 ||
      map.edges.some((e) => e.from === run.nodeId && e.to === run.targetNodeId)) &&
    run.history.every((stage) => node(stage.nodeId)?.archetype === stage.archetype)
  );
}

/**
 * The run to go on with. Leaving in mid-flight costs a tow, or reloading would be a free second try,
 * but the tow alone never ends the run. Like any tow it costs rations and a hull pip, never the last one.
 */
export function resumed(saved: SavedRun, balance: BalanceConfig): RunState {
  const run = structuredClone(saved.run);
  if (!saved.inFlight) return run;
  const tow = balance.hunger.towRations * run.stats.hungerMul;
  const needsTowAnyway =
    run.phase === 'map' && Math.abs(run.exitBearing) > balance.run.maxExitBearing;
  const spared = TUNING.towSparesRations + (needsTowAnyway ? tow : 0);
  run.res.snacks = Math.max(Math.min(run.res.snacks, spared), run.res.snacks - tow);
  if (run.res.hull > 1) run.res.hull -= 1;
  return run;
}
