/** Scoring (07-economy §9). */
import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseResult } from '@/contracts/cruise';
import type { StageResult } from '@/contracts/run';
import type { TransitResult } from '@/contracts/transit';

/** Points for one stage. The bonuses for a clean or fast stage need the ship to leave it alive. */
export function stageScore(
  stage: StageResult,
  result: TransitResult,
  survived: boolean,
  parOut: number | undefined,
  balance: BalanceConfig,
): number {
  const s = balance.score;
  let points =
    s.perDw * result.dwGained + s.perPickup * result.pickupCount + s.perfectSling * result.perfects;
  if (survived && stage.damageTaken === 0) points += s.flawlessStage;
  // The finale is about shedding speed, so it has no par to beat.
  if (survived && parOut !== undefined && stage.wOut > parOut) points += s.beatPar;
  return points;
}

/** Points for one leg. */
export function legScore(result: CruiseResult, balance: BalanceConfig): number {
  const s = balance.score;
  return (
    s.perPickup * result.pickupCount +
    s.cleanRing * result.cleanRings +
    s.demolish * result.demolished +
    s.perFlowSecond * result.bestFlow
  );
}

export const winScore = (rationsLeft: number, balance: BalanceConfig): number =>
  balance.score.winBonus + balance.score.perRationLeft * rationsLeft;
