/** The numbers in the corner of the comparison pages. Both pages use these words. */

const TUNING = {
  /** Pictures a second are the mean of so long, and the longest picture is looked for in so long, ms. */
  ...{ mean: 1000, longest: 5000 },
  /** The stutter at the start is looked for in the first so many ms after the first picture. */
  start: 10_000,
};

export class ReadOut {
  private readonly times: { at: number; took: number }[] = [];
  private first: number | null = null;
  private startLongest = 0;
  private lost: string | null = null;
  /** The whole flight, for the tests: when, how long the picture took, how many pieces waited and were late, height. */
  readonly log: [number, number, number, number, number][] = [];

  constructor(private readonly maker: string) {}

  /** A picture was shown at `at`, `took` ms after the last one, or null if there was a pause. */
  add(at: number, took: number | null, waiting: number, late: number, height: number): void {
    this.first ??= at;
    if (took === null) return;
    this.times.push({ at, took });
    while (this.times.length > 0 && at - this.times[0]!.at > TUNING.longest) this.times.shift();
    // A long one counts from where it began: the worst stutter must not fall out of the window by being long.
    if (at - took - this.first < TUNING.start)
      this.startLongest = Math.max(this.startLongest, took);
    this.log.push([at, took, waiting, late, height]);
  }
  /** The graphics device is gone. Said once, and it stays on the screen. */
  loseDevice(at: number, why: string): void {
    this.lost ??= `graphics device lost at ${Math.round(at / 1000)} s: ${why}`;
  }
  get isLost(): string | null {
    return this.lost;
  }
  numbers(now: number) {
    const last = this.times.filter((t) => now - t.at <= TUNING.mean);
    const sum = last.reduce((s, t) => s + t.took, 0);
    return {
      fps: sum > 0 ? (1000 * last.length) / sum : 0,
      longest: this.times.reduce((m, t) => Math.max(m, t.took), 0),
      first: this.first ?? 0,
      startLongest: this.startLongest,
    };
  }
  words(
    now: number,
    s: {
      size: readonly [number, number];
      waiting: number;
      late: number;
      height: string;
      speed: string;
    },
  ): string {
    const n = this.numbers(now);
    const ms = (x: number) => `${Math.round(x).toLocaleString('en-US')} ms`;
    return [
      `${this.maker} · ${s.size[0]} × ${s.size[1]}`,
      `${Math.round(n.fps)} pictures a second`,
      `longest picture in the last 5 s: ${ms(n.longest)}`,
      `ground pieces waiting: ${s.waiting} · late: ${s.late}`,
      `height ${s.height} · speed ${s.speed}`,
      `start: first picture after ${ms(n.first)}, longest picture in the first 10 s: ${ms(n.startLongest)}`,
    ].join('\n');
  }
}
