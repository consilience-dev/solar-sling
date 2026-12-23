const TUNING = {
  transit: { base: 1.25, gammaExp: 0.5 },
  cruise: { base: 1.2, gammaExp: 0.3 },
  max: 3.5,
  /** Seconds in which the pace follows a change of speed. */
  easeSeconds: 0.5,
};

/** Simulated seconds per real second for a ship of rapidity `w`: the faster the ship, the faster the game. */
export function paceOf(mode: 'transit' | 'cruise', w: number): number {
  const { base, gammaExp } = TUNING[mode];
  return Math.min(TUNING.max, base * Math.cosh(w) ** gammaExp);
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
