/**
 * Contracts v7 fields the sim already uses. Until v7 lands they are read through these helpers, which
 * leave the reel off when the balance has no numbers for it. So it switches on when v7 lands, together
 * with the view and the generators that must know about it. Delete this file afterwards and read the fields directly.
 */
import type { BalanceConfig, ShipStats, TransitInput } from '@/contracts';

export interface ReelTuning {
  /** Share of the radius reeled in per second by itself, and extra at full reel input. */
  reelAuto: number;
  reelK: number;
  /** Rapidity gained per unit of ln(shrink). */
  windK: number;
}
const OFF: ReelTuning = { reelAuto: 0, reelK: 0, windK: 0 };

export function reelTuning(balance: BalanceConfig): ReelTuning {
  const t = balance.transit as Partial<ReelTuning>;
  return t.windK === undefined ? OFF : (t as ReelTuning);
}

/** Share of the wind-up a release keeps, by quality: perfect, good, ok, bad. */
const WIND_KEEP: readonly number[] = [1, 0.6, 0.3, 0];
export const windKeep = (balance: BalanceConfig): readonly number[] =>
  (balance.transit as { windKeep?: readonly number[] }).windKeep ?? WIND_KEEP;

export type ReelStats = ShipStats & { reelMul?: number; windMul?: number };
export type ReelInput = TransitInput & { reel?: number };
