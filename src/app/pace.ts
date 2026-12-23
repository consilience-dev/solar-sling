import type { BalanceConfig } from '@/contracts';

const TUNING = {
  /** Seconds in which the pace follows a change of speed. */
  easeSeconds: 0.5,
  /** Seconds to slow down for a hold, and to be back at full pace after it. */
  focusSeconds: 0.15,
  unfocusSeconds: 0.3,
  /** The clock of a hold when the balance does not say, see `holdPace`. */
  hold: 1.6,
  holdMin: 0.85,
  spinFocus: 12,
  /** Fastest clock in a system when the balance does not say. */
  transitMax: 2.2,
};

/** Simulated seconds per real second for a ship of rapidity `w`: the faster the ship, the faster the game. */
export function paceOf(mode: 'transit' | 'cruise', w: number, balance: BalanceConfig): number {
  const { paceTransit, paceGammaExp, paceCruise, paceCruiseGammaExp, paceMax } = balance.run;
  const { paceTransitMax = TUNING.transitMax } = balance.run;
  // A flight gets longer with speed, so it may run faster. A system does not, and would rush by.
  const [base, exp, most] =
    mode === 'cruise'
      ? [paceCruise, paceCruiseGammaExp, paceMax]
      : [paceTransit, paceGammaExp, Math.min(paceMax, paceTransitMax)];
  return Math.min(most, base * Math.cosh(w) ** exp);
}

/**
 * Highest pace on a line that turns at `omega` rad per sim second. It falls as the ship whirls faster, so
 * that the moment for a perfect release stays long enough to hit.
 */
export function holdPace(omega: number, { run }: BalanceConfig): number {
  const { paceHold = TUNING.hold, paceHoldMin = TUNING.holdMin } = run;
  const { spinFocus = TUNING.spinFocus } = run;
  return Math.min(paceHold, Math.max(paceHoldMin, spinFocus / Math.max(omega, 1e-6)));
}

/** Follows the pace smoothly, so that a sling is felt as a surge and not as a jump cut. */
export class Pace {
  private value: number | null = null;
  /** 0 in free flight, 1 while the ship is held. */
  private focus = 0;
  /** `hold` of the current or last hold, so that letting go does not jump. */
  private held = Number.POSITIVE_INFINITY;

  reset(): void {
    this.value = null;
    this.focus = 0;
    this.held = Number.POSITIVE_INFINITY;
  }

  follow(target: number, dt: number): number {
    this.value ??= target;
    this.value += (target - this.value) * (1 - Math.exp(-dt / TUNING.easeSeconds));
    return this.value;
  }

  /** Slows `pace` to at most `hold` while the ship hangs on a line. A `hold` of null means free flight. */
  focused(pace: number, hold: number | null, dt: number): number {
    if (hold !== null) this.held = hold;
    this.focus =
      hold !== null
        ? Math.min(1, this.focus + dt / TUNING.focusSeconds)
        : Math.max(0, this.focus - dt / TUNING.unfocusSeconds);
    return pace + (Math.min(pace, this.held) - pace) * this.focus;
  }
}
