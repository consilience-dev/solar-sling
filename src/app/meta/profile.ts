import { CODEX } from '@/content';
import type { BalanceConfig, Difficulty, RunState, RunStatus } from '@/contracts';
import { run as runLogic } from '@/sim';
import type { TripLength } from '@/ui';
import type { SlotDef } from '../persist';
import { isRecord, oneOf, recordOf, subsetOf, tally } from '../persist/shape';
import { PAINTS, type PaintId } from './milestones';
import { DIFFICULTIES, LENGTHS } from './run-save';

const TUNING = {
  /** Days of daily results kept. */
  dailyDays: 60,
};

const STATUSES: readonly RunStatus[] = [
  'active',
  'won',
  'starved',
  'destroyed',
  'swallowed',
  'abandoned',
];

const TRIPS: readonly TripLength[] = ['short', ...LENGTHS];

/** A short run is a snack run by its config, but its scores are compared among themselves. */
export const tripOf = ({ config }: RunState, isShort: boolean): TripLength =>
  isShort ? 'short' : config.length;

export type BestScores = Record<Difficulty, Record<TripLength, number>>;

export interface Stats {
  runs: number;
  wins: number;
  /** Highest rapidity ever reached. */
  topW: number;
  /** Longest flow in the 3D flight, seconds. */
  longestFlow: number;
  lightYears: number;
  shipYears: number;
  galaxyYears: number;
}

/** One day's daily run. The first attempt is the scored one. */
export interface DailyResult {
  /** `active` until the scored attempt has ended. */
  status: RunStatus;
  score: number;
  /** Best of the day, practice included. */
  best: number;
}

/** Everything that outlives a run. */
export interface Profile {
  /** Codex keys in the order they were found. */
  codex: string[];
  paints: PaintId[];
  paint: PaintId;
  stats: Stats;
  best: BestScores;
  /** By ISO date. */
  daily: Record<string, DailyResult>;
}

const PAINT_IDS = PAINTS.map((paint) => paint.id);
const CODEX_KEYS = CODEX.map((entry) => entry.key);

export const profileSlot: SlotDef<Profile> = {
  key: 'profile',
  version: 1,
  migrations: {},
  fallback: () => parseProfile({}),
  parse: (data) => (isRecord(data) ? parseProfile(data) : undefined),
};

/** Field by field, so one bad value does not cost the player the rest. */
function parseProfile(data: Record<string, unknown>): Profile {
  const stats = recordOf(data.stats);
  const paints = [...new Set<PaintId>(['classic', ...subsetOf(data.paints, PAINT_IDS)])];
  return {
    codex: subsetOf(data.codex, CODEX_KEYS),
    paints,
    paint: oneOf(data.paint, paints, 'classic'),
    stats: {
      runs: tally(stats.runs),
      wins: tally(stats.wins),
      topW: tally(stats.topW),
      longestFlow: tally(stats.longestFlow),
      lightYears: tally(stats.lightYears),
      shipYears: tally(stats.shipYears),
      galaxyYears: tally(stats.galaxyYears),
    },
    best: parseBest(recordOf(data.best)),
    daily: recentDays(parseDaily(recordOf(data.daily))),
  };
}

function parseBest(data: Record<string, unknown>): BestScores {
  const row = (difficulty: Difficulty) => {
    const scores = recordOf(data[difficulty]);
    return Object.fromEntries(TRIPS.map((t) => [t, tally(scores[t])])) as Record<
      TripLength,
      number
    >;
  };
  return Object.fromEntries(DIFFICULTIES.map((d) => [d, row(d)])) as BestScores;
}

function parseDaily(data: Record<string, unknown>): Record<string, DailyResult> {
  const daily: Record<string, DailyResult> = {};
  for (const [date, value] of Object.entries(data)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !isRecord(value)) continue;
    const status = oneOf(value.status, STATUSES, 'abandoned');
    daily[date] = { status, score: tally(value.score), best: tally(value.best) };
  }
  return daily;
}

function recentDays(daily: Record<string, DailyResult>): Record<string, DailyResult> {
  // ISO dates sort by time.
  const days = Object.keys(daily).sort().slice(-TUNING.dailyDays);
  return Object.fromEntries(days.map((date) => [date, daily[date]!]));
}

/** Notes the start of a daily run. Returns null when the day's scored attempt is already taken. */
export function withDailyStarted(profile: Profile, date: string): Profile | null {
  if (profile.daily[date]) return null;
  const started: DailyResult = { status: 'active', score: 0, best: 0 };
  return { ...profile, daily: recentDays({ ...profile.daily, [date]: started }) };
}

/** Books a run that has ended with `score` points in all. */
export function withRunEnded(
  profile: Profile,
  run: RunState,
  score: number,
  { practice, trip }: { practice: boolean; trip: TripLength },
  balance: BalanceConfig,
): Profile {
  const { stats, best } = profile;
  const { difficulty, length, daily: date } = run.config;
  const layers = runLogic.layerCount(length, balance);
  const start = runLogic.legTable(layers, balance).radiusLy[0]!;
  const day = date === null ? undefined : profile.daily[date];
  const daily = { ...profile.daily };
  if (date !== null && day) {
    const scored = practice ? {} : { status: run.status, score };
    daily[date] = { ...day, ...scored, best: Math.max(day.best, score) };
  }
  return {
    ...profile,
    stats: {
      ...stats,
      runs: stats.runs + 1,
      wins: stats.wins + (run.status === 'won' ? 1 : 0),
      topW: Math.max(stats.topW, run.maxW),
      lightYears: stats.lightYears + Math.max(0, start - run.distanceLy),
      shipYears: stats.shipYears + run.shipYears,
      galaxyYears: stats.galaxyYears + run.galaxyYears,
    },
    best: {
      ...best,
      [difficulty]: {
        ...best[difficulty],
        [trip]: Math.max(best[difficulty][trip], score),
      },
    },
    daily,
  };
}
