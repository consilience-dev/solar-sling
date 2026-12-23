const TUNING = {
  /** A pickup takes this long to fly into its arc, s. The same as in view/effects. */
  flight: 0.2,
  /** How fast the arc then grows, and its pulse fades, 1/s. */
  grow: 7,
  fade: 2.5,
};

/** What an arc beside the ship shows: a pickup counts when it has got there, and then the arc is seen to grow. */
export class Arc {
  level = 0;
  pulse = 0;
  private wait = 0;

  reset(level: number): void {
    this.level = level;
    this.pulse = 0;
    this.wait = 0;
  }
  /** A pickup has left the board. */
  expect(): void {
    this.wait = TUNING.flight;
  }
  /** Returns true in the moment a pickup arrives. */
  update(level: number, dt: number): boolean {
    this.pulse = Math.max(0, this.pulse - dt * TUNING.fade);
    const wasWaiting = this.wait > 0;
    this.wait = Math.max(0, this.wait - dt);
    const arrives = wasWaiting && this.wait === 0;
    if (arrives) this.pulse = 1;
    if (level < this.level) this.level = level;
    else if (this.wait === 0) this.level += (level - this.level) * Math.min(1, dt * TUNING.grow);
    return arrives;
  }
}
