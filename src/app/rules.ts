import type { BalanceConfig } from '@/contracts';
import { firstRunBalance } from '@/gen/galaxy';

/** The rules a run is played by. A short one is a snack run with fewer systems. */
export const runRules = (balance: BalanceConfig, isShort: boolean): BalanceConfig =>
  isShort ? firstRunBalance(balance) : balance;
