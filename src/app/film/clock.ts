/**
 * The film's clock. It follows the clock of the sound, which moves in small jumps, so between them it runs on by itself
 * and is drawn gently toward the sound. It never runs backward by itself.
 */
export const TUNING = {
  /** The share of the difference that is made up with each picture. */
  pull: 0.04,
  /** More than this many seconds apart, it jumps to where the sound is. */
  jump: 0.12,
} as const;

export class FilmClock {
  now = 0;

  set(time: number): void {
    this.now = time;
  }
  /** `passed` seconds after the last picture. `sound` is where the sound is, or null while none plays. */
  step(passed: number, sound: number | null): number {
    const next = this.now + passed;
    if (sound === null) this.now = next;
    else if (Math.abs(sound - next) > TUNING.jump) this.now = sound;
    else this.now = Math.max(this.now, next + (sound - next) * TUNING.pull);
    return this.now;
  }
}
