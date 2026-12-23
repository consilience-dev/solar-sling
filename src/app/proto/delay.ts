/** Figures for the delay from hand to screen, as far as a page can know them. It reads no clock and draws nothing. */

const TUNING = {
  /** Frames that the figures look back on. */
  frames: 120,
  /** Seconds from one flash to the next, and how long one is lit. */
  beat: 0.8,
  lit: 0.1,
  /** Flashes to find the beat with, before taps count. */
  leadIn: 3,
  taps: 10,
};

/** The last frames: mean and worst. */
export class Recent {
  private readonly values: number[] = [];

  add(value: number): void {
    this.values.push(value);
    if (this.values.length > TUNING.frames) this.values.shift();
  }

  get mean(): number {
    const { length } = this.values;
    return length > 0 ? this.values.reduce((sum, v) => sum + v, 0) / length : 0;
  }

  get worst(): number {
    return Math.max(0, ...this.values);
  }

  clear(): void {
    this.values.length = 0;
  }
}

/** Ten taps in time with a flash. */
export class TapTest {
  /** How far each tap came after its flash, s. Below 0 it came before. */
  readonly offsets: number[] = [];
  private began: number | null = null;

  get isRunning(): boolean {
    return this.began !== null;
  }

  /** What is left to tap. */
  get left(): number {
    return TUNING.taps - this.offsets.length;
  }

  start(now: number): void {
    this.offsets.length = 0;
    this.began = now;
  }

  stop(): void {
    this.began = null;
  }

  /** Whether the flash is lit in the frame of this moment. */
  isLit(now: number): boolean {
    if (this.began === null) return false;
    return (now - this.began) % TUNING.beat < TUNING.lit;
  }

  /** A press was read in the frame of this moment. The first flashes are only there to find the beat. */
  tap(now: number): void {
    if (this.began === null) return;
    const beats = (now - this.began) / TUNING.beat;
    const nearest = Math.round(beats);
    if (nearest < TUNING.leadIn) return;
    this.offsets.push((beats - nearest) * TUNING.beat);
    if (this.left === 0) this.stop();
  }

  /** The mean offset once all taps are in, s. */
  get mean(): number | null {
    if (this.left > 0) return null;
    return this.offsets.reduce((sum, v) => sum + v, 0) / this.offsets.length;
  }
}
