import type { BalanceConfig, ReasonId, RunLength, RunState } from '@/contracts';
import { tanh } from '@/core';
import { run as runLogic } from '@/sim';

/**
 * What each reason adds to the score. Reasons only change score and text for now. The name and
 * description of each are in `content/strings.ts`.
 */

const TUNING = {
  /** Seconds a system takes at par. */
  parSystemSeconds: 45,
};

export interface ReasonRule {
  /** Available from the start, or after the first win. */
  unlock: 'start' | 'win';
  /** Arrive within this many times the par ship time. */
  shipTimeLimit?: number;
  /** Arrive within this window, in multiples of the par delay (see `parTimes`). */
  delayWindow?: readonly [number, number];
  /** Points for arriving inside every limit above. */
  arrivalBonus: number;
  /** Extra points for each stage without damage, in multiples of the usual ones. */
  flawlessMul: number;
  /** Points lost for each hull pip of damage. Never takes more than the reason has earned. */
  damagePenalty: number;
}

export const REASON_RULES: Readonly<Record<ReasonId, ReasonRule>> = {
  hungry: { unlock: 'start', arrivalBonus: 0, flawlessMul: 0, damagePenalty: 0 },
  delivery: {
    unlock: 'win',
    shipTimeLimit: 1.3,
    arrivalBonus: 2000,
    flawlessMul: 0,
    damagePenalty: 0,
  },
  reservation: {
    unlock: 'win',
    delayWindow: [0.7, 1.15],
    arrivalBonus: 2500,
    flawlessMul: 0,
    damagePenalty: 0,
  },
  dateNight: { unlock: 'win', arrivalBonus: 0, flawlessMul: 1, damagePenalty: 100 },
};

/**
 * Times for a run at par speed.
 *
 * Galaxy time hardly varies, because even light needs most of it. What the pilot decides is the delay:
 * how much later than light the ship arrives.
 */
export function parTimes(
  length: RunLength,
  balance: BalanceConfig,
): { shipYears: number; lightYears: number; delayYears: number } {
  const layers = runLogic.layerCount(length, balance);
  const { legLy, tauStarYears } = runLogic.legTable(layers, balance);
  const inSystems =
    legLy.length * TUNING.parSystemSeconds * balance.hunger.transitRationsPerSecond * tauStarYears;
  const times = { shipYears: 0, lightYears: 0, delayYears: inSystems };
  legLy.forEach((ly, k) => {
    const w = runLogic.parW(k + 1, layers, balance);
    // Rations at a hunger of 1 are ship time in units of tau*.
    times.shipYears += runLogic.legRations(ly, w, tauStarYears, 1) * tauStarYears;
    times.lightYears += ly;
    times.delayYears += ly / tanh(w) - ly;
  });
  times.shipYears += inSystems;
  return times;
}

export interface ReasonBonus {
  points: number;
  /** Whether the ship arrived in time. Null for a reason without a time limit. */
  onTime: boolean | null;
}

/** Points on top of `run.score`, for a run that has ended. */
export function reasonBonus(run: RunState, balance: BalanceConfig): ReasonBonus {
  const rule = REASON_RULES[run.config.reason];
  const flawless = run.history.filter((stage) => stage.damageTaken === 0).length;
  const damage = run.history.reduce((sum, stage) => sum + stage.damageTaken, 0);
  const mood =
    flawless * balance.score.flawlessStage * rule.flawlessMul - damage * rule.damagePenalty;

  let onTime: boolean | null = null;
  if (rule.shipTimeLimit !== undefined || rule.delayWindow) {
    const par = parTimes(run.config.length, balance);
    const delay = (run.galaxyYears - par.lightYears) / par.delayYears;
    const [from, to] = rule.delayWindow ?? [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
    onTime =
      run.status === 'won' &&
      run.shipYears <= par.shipYears * (rule.shipTimeLimit ?? Number.POSITIVE_INFINITY) &&
      delay >= from &&
      delay <= to;
  }
  return { points: Math.round(Math.max(0, mood) + (onTime ? rule.arrivalBonus : 0)), onTime };
}
