import type { BalanceConfig, GalaxyMap } from '@/contracts';

const TUNING = {
  /** Rapidity a ship may carry above par. Without a limit, three good systems make hunger irrelevant. */
  leadCap: 0.6,
};

/**
 * The balance for the system at `layer` and for the leg after it: the same numbers, with the top speed held
 * to a fixed lead over par. The finale has no leg to save up for, so it keeps the full range.
 */
export function stageBalance(layer: number, map: GalaxyMap, balance: BalanceConfig): BalanceConfig {
  const par = map.parW[layer + 1];
  if (par === undefined) return balance;
  const maxW = Math.min(balance.run.maxW, par + TUNING.leadCap);
  return { ...balance, run: { ...balance.run, maxW } };
}
