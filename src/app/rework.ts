import type { BalanceConfig, RunState } from '@/contracts';

/**
 * The first playtest's rules (plan item FB1), applied from outside until contracts v7 and the run logic carry
 * them. Then this file goes.
 */
const TUNING = {
  startW: 0.6,
  startSnacks: 2,
  /** Hunger is off. Not zero, because ship time is worked out from rations by dividing by this. */
  hungerMul: 1e-6,
  transitSteerFuel: 6,
  cruise: { steerRate: 0.9, steerMassK: 0.3, steerFuelPerSecond: 0 },
  /** Rations that repair one hull pip at the end of a stage. */
  snackHeal: 1,
};

export function reworkBalance(balance: BalanceConfig): BalanceConfig {
  const { appetizer, main, spicy } = balance.difficulty;
  const fed = { hungerMul: TUNING.hungerMul, startSnacksBonus: 0 };
  return {
    ...balance,
    run: {
      ...balance.run,
      startW: TUNING.startW,
      start: { ...balance.run.start, snacks: TUNING.startSnacks },
    },
    transit: { ...balance.transit, steerFuelPerSecond: TUNING.transitSteerFuel },
    cruise: { ...balance.cruise, ...TUNING.cruise },
    difficulty: {
      appetizer: { ...appetizer, ...fed },
      main: { ...main, ...fed },
      spicy: { ...spicy, ...fed },
    },
  };
}

/** Snacks are treats now: at the end of a stage they repair the hull, one pip each. */
export function eatToHeal(run: RunState): void {
  const { res, stats } = run;
  if (run.status !== 'active') return;
  while (res.hull < stats.maxHull && res.snacks >= TUNING.snackHeal) {
    res.snacks -= TUNING.snackHeal;
    res.hull++;
  }
}
