import type { crossing } from '@/sim';

const TUNING = {
  /** So long after the gate, and so long before the arrival and after it, a slow frame counts as one at the join, s. */
  window: 1.5,
};

/** The longest frame at the two joins of a crossing, where a new scene comes in. In ms, for a line to copy. */
export class Joins {
  private gate = 0;
  private arrival = 0;

  start(): void {
    this.gate = this.arrival = 0;
  }

  /** `seconds` on the screen since the gate, and how long the frame before this one took, s. */
  see({ total }: crossing.Showing, seconds: number, took: number): void {
    if (seconds < 0) return;
    if (seconds <= TUNING.window) this.gate = Math.max(this.gate, took);
    if (seconds >= total - TUNING.window) this.arrival = Math.max(this.arrival, took);
  }

  toString(): string {
    const ms = (s: number) => Math.round(s * 1000);
    return `longest frame ${ms(this.gate)} ms at the gate, ${ms(this.arrival)} ms at the arrival`;
  }
}
