/** Scoring (07-economy §9). */
import type { BalanceConfig } from '@/contracts/balance';
import type { StageResult } from '@/contracts/run';
import type { TransitResult } from '@/contracts/transit';

/** Counts the Transit result does not carry yet (CCR E1-1). Missing counts score nothing. */
export type CountedResult = TransitResult & { perfects?: number; pickupCount?: number };

/** Points for one stage. The bonuses for a clean or fast stage need the ship to leave it alive. */
export function stageScore(
  stage: StageResult,
  result: CountedResult,
  survived: boolean,
  parOut: number | undefined,
  balance: BalanceConfig,
): number {
  const s = balance.score;
  let points =
    s.perDw * result.dwGained +
    s.perPickup * (result.pickupCount ?? 0) +
    s.perfectSling * (result.perfects ?? 0);
  if (survived && stage.damageTaken === 0) points += s.flawlessStage;
  // The finale is about shedding speed, so it has no par to beat.
  if (survived && parOut !== undefined && stage.wOut > parOut) points += s.beatPar;
  return points;
}

export const winScore = (rationsLeft: number, balance: BalanceConfig): number =>
  balance.score.winBonus + balance.score.perRationLeft * rationsLeft;
