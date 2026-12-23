/** Scoring (07-economy §9). */
import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseResult } from '@/contracts/cruise';
import type { StageResult } from '@/contracts/run';
import type { TransitResult } from '@/contracts/transit';

/**
 * Points for one stage. The bonuses for a clean or fast stage need the ship to leave it alive.
 * `parOut` is the par rapidity on leaving, or null at the finale.
 */
export function stageScore(
  stage: StageResult,
  result: TransitResult,
  survived: boolean,
  parOut: number | null,
  balance: BalanceConfig,
): number {
  const s = balance.score;
  // Only gains count, never losses. At the finale the job is to brake, so speed neither adds nor subtracts.
  const gained = parOut === null ? 0 : result.dwGained;
  let points =
    s.perDw * gained + s.perPickup * result.pickupCount + s.perfectSling * result.perfects;
  if (survived && stage.damageTaken === 0) points += s.flawlessStage;
  if (survived && parOut !== null && stage.wOut > parOut) points += s.beatPar;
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
