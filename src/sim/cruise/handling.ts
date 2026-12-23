import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseState } from '@/contracts/cruise';

export interface Handling {
  steerRate: number;
  steerMassK: number;
  steerFuelPerSecond: number;
  /** Time constant (s) with which the turn rate follows the stick. */
  steerResponse: number;
}

/** The values of contracts v7, for a BalanceConfig from before it. */
const FALLBACK: Handling = {
  steerRate: 0.9,
  steerMassK: 0.3,
  steerFuelPerSecond: 0,
  steerResponse: 0.12,
};

/**
 * Handling numbers for this balance. A config without `steerResponse` predates the smooth handling, and its
 * other steering numbers are tuned for the old one, so all four are replaced together.
 * Contracts v7 makes this file unnecessary.
 */
export function handling(balance: BalanceConfig): Handling {
  const cruise = balance.cruise as BalanceConfig['cruise'] & Partial<Handling>;
  return cruise.steerResponse === undefined ? FALLBACK : (cruise as Handling);
}

/** Turn rate at full stick, rad/s. Fast ships turn more slowly. */
export function fullTurnRate(s: CruiseState): number {
  const { steerRate, steerMassK } = handling(s.balance);
  return (steerRate * s.stats.steerRateMul) / (1 + steerMassK * s.w);
}
