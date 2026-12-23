import { DT } from '@/contracts';

const TUNING = {
  /** Beyond this many ticks in one frame time is dropped, so a slow machine slows down instead of spiralling. */
  maxTicksPerFrame: 24,
  hitStopSeconds: 0.06,
  stretchScale: 0.8,
  stretchSeconds: 0.3,
};

/** Rounding slack, so that 1/60 s is two ticks and never one. */
const EPSILON = DT * 1e-6;

/** Turns real frame times into whole simulation ticks. */
export class FixedLoop {
  /** Assist setting, 0.7 to 1. */
  gameSpeed = 1;
  /** Simulated seconds per second, set by the game before each frame. */
  pace = 1;
  private accumulator = 0;
  private hitStopLeft = 0;
  private stretchLeft = 0;

  /**
   * Runs the ticks that `dt` real seconds are worth and returns the interpolation factor, 0..1.
   * `tick` returns false to stop for this frame, for example when the mode changed.
   */
  advance(dt: number, tick: () => boolean): number {
    this.accumulator += this.simSeconds(Number.isFinite(dt) ? Math.max(0, dt) : 0);
    let ticks = 0;
    while (this.accumulator >= DT - EPSILON) {
      if (ticks === TUNING.maxTicksPerFrame) {
        this.accumulator = 0;
        break;
      }
      this.accumulator = Math.max(0, this.accumulator - DT);
      ticks++;
      if (!tick()) {
        this.accumulator = 0;
        break;
      }
    }
    return Math.min(1, this.accumulator / DT);
  }

  /** Freezes the simulation for a moment after a hit. */
  hitStop(): void {
    this.hitStopLeft = TUNING.hitStopSeconds;
  }

  /** Slows time briefly after a perfect release. */
  stretch(): void {
    this.stretchLeft = TUNING.stretchSeconds;
  }

  reset(): void {
    this.accumulator = 0;
    this.hitStopLeft = 0;
    this.stretchLeft = 0;
  }

  private simSeconds(dt: number): number {
    const frozen = Math.min(dt, this.hitStopLeft);
    this.hitStopLeft -= frozen;
    const running = dt - frozen;
    const slow = Math.min(running, this.stretchLeft);
    this.stretchLeft -= slow;
    return (running - slow + slow * TUNING.stretchScale) * this.gameSpeed * this.pace;
  }
}
