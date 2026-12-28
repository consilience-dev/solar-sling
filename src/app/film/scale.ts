/** Lowers the size a shot is drawn at when its pictures take too long, and remembers it for the next time. */
export const TUNING = {
  least: 0.5,
  /** Over this many milliseconds a picture is too slow: measured on the chip and in code, or between two pictures. */
  most: 15,
  gap: 18.5,
  /** After a change it waits this many pictures, then looks at the middle one of as many. */
  wait: 8,
  look: 9,
  /** The size goes down by at least this share in one step. */
  step: 0.08,
} as const;

export class Scale {
  private readonly known = new Map<string, number>();
  private readonly seen: number[] = [];
  private wait = 0;
  private shot = '';

  constructor(private readonly isFixed = false) {}

  /** A shot begins. A shot not seen before starts at full size. */
  enter(shot: string): number {
    this.shot = shot;
    this.rest();
    return this.now;
  }
  get now(): number {
    return this.known.get(this.shot) ?? 1;
  }
  private rest(): void {
    this.seen.length = 0;
    this.wait = TUNING.wait;
  }
  /** A picture took this long. `work` is what chip or code needed for it, if that is known. Says if the size changes. */
  picture(gap: number, work: number | null): boolean {
    if (this.isFixed || this.wait-- > 0) return false;
    // Without the chip's own time only the gap tells, and it never falls below the screen's own rhythm.
    this.seen.push(work === null ? (gap > TUNING.gap ? gap : 0) : gap > TUNING.gap ? work : 0);
    if (this.seen.length < TUNING.look) return false;
    const middle = this.seen.sort((a, b) => a - b)[TUNING.look >> 1]!;
    const was = this.now;
    this.rest();
    if (middle <= TUNING.most || was <= TUNING.least) return false;
    const next = Math.min(was * Math.sqrt(TUNING.most / middle), was - TUNING.step);
    this.known.set(this.shot, Math.max(TUNING.least, next));
    return true;
  }
}
