import type { BalanceConfig } from '@/contracts';

const TUNING = {
  /** Seconds in which the pace follows a change of speed. */
  easeSeconds: 0.5,
  /** Seconds to slow down for a hold, and to be back at full pace after it. */
  focusSeconds: 0.15,
  unfocusSeconds: 0.3,
  /** Highest pace during a hold when the balance does not say. */
  hold: 1.6,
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
  /** 0 in free flight, 1 while the ship is held. */
  private focus = 0;

  reset(): void {
    this.value = null;
    this.focus = 0;
  }

  follow(target: number, dt: number): number {
    this.value ??= target;
    this.value += (target - this.value) * (1 - Math.exp(-dt / TUNING.easeSeconds));
    return this.value;
  }

  /** Slows `pace` to at most `hold` while the ship hangs on a line, so that every grab is a moment of focus. */
  focused(pace: number, isHeld: boolean, dt: number, hold: number = TUNING.hold): number {
    this.focus = isHeld
      ? Math.min(1, this.focus + dt / TUNING.focusSeconds)
      : Math.max(0, this.focus - dt / TUNING.unfocusSeconds);
    return pace + (Math.min(pace, hold) - pace) * this.focus;
  }
}
