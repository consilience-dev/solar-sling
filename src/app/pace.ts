import type { BalanceConfig } from '@/contracts';

const TUNING = {
  /** Seconds in which the pace follows a change of speed. */
  easeSeconds: 0.5,
};

/** Simulated seconds per real second for a ship of rapidity `w`: the faster the ship, the faster the game. */
export function paceOf(mode: 'transit' | 'cruise', w: number, balance: BalanceConfig): number {
  const { paceTransit, paceGammaExp, paceCruise, paceCruiseGammaExp, paceMax } = balance.run;
  const [base, exp] =
    mode === 'cruise' ? [paceCruise, paceCruiseGammaExp] : [paceTransit, paceGammaExp];
  return Math.min(paceMax, base * Math.cosh(w) ** exp);
}

/** Follows the pace smoothly, so that a sling is felt as a surge and not as a jump cut. */
export class Pace {
  private value: number | null = null;

  reset(): void {
    this.value = null;
  }

  follow(target: number, dt: number): number {
    this.value ??= target;
    this.value += (target - this.value) * (1 - Math.exp(-dt / TUNING.easeSeconds));
    return this.value;
  }
}
