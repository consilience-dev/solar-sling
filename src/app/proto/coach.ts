/** Points out the dodge while the player does not know it yet, then keeps quiet. */

const TUNING = {
  /** How often each hint is given while the page is open. */
  times: 3,
  /** Seconds without a ring after which the next ring counts as a new rock. The ring itself flickers. */
  gap: 0.6,
};

export class Coach {
  private rocks = 0;
  private skims = 0;
  private misses = 0;
  private mists = 0;
  private quietFor = Number.POSITIVE_INFINITY;
  private prompting = false;
  /** Hints of either kind given in this flight. */
  shown = 0;

  newFlight(): void {
    this.shown = 0;
    this.prompting = false;
    this.quietFor = Number.POSITIVE_INFINITY;
  }

  /** Whether to prompt for a dodge in this frame: a rock has the red ring and the dodge is ready. */
  rock(isRinged: boolean, isReady: boolean, dt: number): boolean {
    if (!isReady) this.prompting = false;
    else if (isRinged && !this.prompting && this.quietFor > TUNING.gap) {
      this.prompting = this.rocks < TUNING.times;
      if (this.prompting) {
        this.rocks += 1;
        this.shown += 1;
      }
    }
    this.quietFor = isRinged ? 0 : this.quietFor + dt;
    if (this.quietFor > TUNING.gap) this.prompting = false;
    return this.prompting;
  }

  /** Whether to say what mist does. */
  mist(): boolean {
    if (this.mists >= TUNING.times) return false;
    this.mists += 1;
    this.shown += 1;
    return true;
  }

  /** Whether to say what this skim did. */
  skim(): boolean {
    if (this.skims >= TUNING.times) return false;
    this.skims += 1;
    this.shown += 1;
    return true;
  }

  /** Whether to say that a close pass would have brought the dodge back, belly first. */
  nearMiss(): boolean {
    if (this.misses >= TUNING.times) return false;
    this.misses += 1;
    this.shown += 1;
    return true;
  }
}
