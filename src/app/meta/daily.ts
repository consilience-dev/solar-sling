import type { BalanceConfig, RunConfig, RunState, RunStatus } from '@/contracts';
import { betaOfW, hashString } from '@/core';
import { run as runLogic } from '@/sim';
import { isPerfect } from './milestones';

const TUNING = {
  /** Digits of the top speed in the share text. */
  speedDigits: 4,
};

/** The day of the daily run. It changes at midnight UTC, for everyone at once. */
export const utcDate = (now: Date): string => now.toISOString().slice(0, 10);

/** Everyone gets the same run on the same day: one seed, Main Course, Full Course. */
export const dailyConfig = (date: string): RunConfig => ({
  seed: hashString(date),
  difficulty: 'main',
  length: 'full',
  reason: 'hungry',
  daily: date,
});

const OUTCOMES: Record<RunStatus, string> = {
  won: 'Reached the diner!',
  starved: 'Ran out of snacks.',
  destroyed: 'Lost the saucer.',
  swallowed: 'Fell into the black hole.',
  abandoned: 'Turned back.',
  active: 'Still flying.',
};

/** Text for sharing a finished daily run. Tells how it went without giving the route away. */
export function shareText(
  run: RunState,
  score: number,
  practice: boolean,
  balance: BalanceConfig,
): string {
  const layers = runLogic.layerCount(run.config.length, balance);
  const stages = run.history.map((stage) => {
    if (isPerfect(stage)) return '🟪';
    if (stage.damageTaken > 0) return '🟧';
    return stage.wOut - stage.wIn >= stage.dwPar ? '🟩' : '🟨';
  });
  return [
    `Solar Sling ${run.config.daily ?? `seed ${run.config.seed}`}${practice ? ' (practice)' : ''}`,
    `🛸 ${OUTCOMES[run.status]} System ${Math.min(run.layer + 1, layers)} of ${layers}`,
    stages.join(''),
    `Score ${thousands(score)}, top speed ${betaOfW(run.maxW).toFixed(TUNING.speedDigits)}c`,
  ].join('\n');
}

const thousands = (n: number): string =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
