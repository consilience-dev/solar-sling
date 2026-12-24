/** Counts frames, and chooses how sharp the picture may be. Knows nothing of the page, so that it can be tested. */
export const METER = {
  /** Minutes of a whole run. A laptop is warm by then. */
  minutes: 10,
  /** The rate to hold, and the sharpness it may give up for that, as a share of the screen's own dots. */
  rate: 60,
  least: 0.4,
  /** The first guess: so many dots in all. */
  dots: 2.6e6,
  /** Seconds between two looks at the sharpness, and the wait before it tries for more: at first, and at most. */
  look: 1.5,
  wait: 20,
  longest: 80,
  /** One try for more. If it turns slow within so many seconds, the try was at fault, and later than that the place was. */
  more: 1.15,
  blame: 5,
  /** So many slow looks in a row before it gives up sharpness. One stumble is not worth a change that is seen. */
  slow: 2,
  /** A frame longer than this, ms, was a pause and not a slow frame. */
  pause: 1000,
};

export interface Minute {
  /** Mean frames a second, and those of the slowest hundredth of the frames. */
  mean: number;
  slow: number;
  /** The mean over the minute. */
  sharp: number;
}

const sorted = (list: readonly number[]) => [...list].sort((a, b) => a - b);

/** Frames a second over some frame times in ms: the mean, and at the slowest hundredth. */
export function rates(times: readonly number[]): { mean: number; slow: number } {
  if (times.length === 0) return { mean: 0, slow: 0 };
  const whole = times.reduce((a, b) => a + b, 0);
  const tail = sorted(times).slice(-Math.max(1, Math.round(times.length / 100)));
  return {
    mean: (1000 * times.length) / whole,
    slow: (1000 * tail.length) / tail.reduce((a, b) => a + b, 0),
  };
}

export class Meter {
  readonly minutes: Minute[] = [];
  /** ms of the last second and of the running minute. */
  private last: number[] = [];
  private minute: number[] = [];
  private spent = 0;
  private looked = 0;
  private calm = 0;
  private bad = 0;
  /** After a try for more that failed it waits longer, until the picture turns slow for another reason. */
  private patience = METER.wait;
  private tried: { at: number; from: number } | null = null;
  /** Sharpness times ms, over the running minute. */
  private sum = 0;
  isAuto = true;

  /** It never tries for more than `most`: a picture that turns softer and sharper looks worse than either. */
  constructor(
    public sharp: number,
    public most = 1,
  ) {}

  static first(width: number, height: number): number {
    return Math.max(METER.least, Math.min(1, Math.sqrt(METER.dots / (width * height))));
  }

  /** Seconds run, without the pauses. */
  get seconds(): number {
    return this.spent / 1000;
  }
  get isDone(): boolean {
    return this.minutes.length >= METER.minutes;
  }
  now(): { mean: number; slow: number } {
    return rates(this.last);
  }

  /** Takes a frame's length, ms. True when the sharpness has changed. */
  frame(ms: number): boolean {
    if (ms > METER.pause || ms <= 0) return false;
    this.spent += ms;
    this.last.push(ms);
    let sum = this.last.reduce((a, b) => a + b, 0);
    while (sum > 2000 && this.last.length > 1) sum -= this.last.shift()!;
    this.minute.push(ms);
    this.sum += this.sharp * ms;
    if (this.spent >= 60_000 * (this.minutes.length + 1)) {
      const whole = this.minute.reduce((a, b) => a + b, 0);
      this.minutes.push({ ...rates(this.minute), sharp: this.sum / whole });
      this.minute = [];
      this.sum = 0;
    }
    if (this.isAuto && this.seconds - this.looked >= METER.look) {
      this.looked = this.seconds;
      return this.look();
    }
    return false;
  }

  private look(): boolean {
    const { mean } = this.now();
    const before = this.sharp;
    if (mean < METER.rate * 0.96) {
      this.calm = 0;
      if (++this.bad < METER.slow) return false;
      this.bad = 0;
      const isOurs = this.tried !== null && this.seconds - this.tried.at <= METER.blame;
      if (isOurs) {
        this.sharp = this.tried!.from;
        this.patience = Math.min(METER.longest, this.patience * 2);
      } else {
        // The time of a frame goes about with the number of dots.
        const share = Math.max(0.8, Math.min(0.96, Math.sqrt(mean / METER.rate)));
        this.sharp = Math.max(METER.least, this.sharp * share);
        this.patience = METER.wait;
      }
      this.tried = null;
    } else {
      this.bad = 0;
      this.calm += METER.look;
      if (this.calm >= this.patience && this.sharp < this.most) {
        this.tried = { at: this.seconds, from: this.sharp };
        this.sharp = Math.min(this.most, this.sharp * METER.more);
        this.calm = 0;
      }
    }
    // What was counted before a change says nothing about the picture after it.
    if (before !== this.sharp) this.last = [];
    return Math.abs(before - this.sharp) > 1e-4;
  }
}
