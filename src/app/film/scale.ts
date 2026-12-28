/**
 * Lowers the size a shot is drawn at when it would fall under 45 pictures a second, and remembers it for the next time.
 * Everything else stays at full size: a few pictures less a second are fine, a softer face is not.
 */
export const TUNING = {
  least: 0.8,
  /** So long between two pictures, on average, is too long: 45 a second. */
  gap: 1000 / 45,
  /** The chip should then need no more than this for one. */
  most: 15,
  /** After a change it waits this many pictures, then looks at as many. A stop at a cut is not counted. */
  wait: 12,
  look: 30,
  stop: 60,
  /** The size goes down by at least this share in one step. */
  step: 0.08,
} as const;

export class Scale {
  private readonly known = new Map<string, number>();
  private readonly seen: { gap: number; cost: number }[] = [];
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
  /**
   * A picture took this long, and the chip and the code needed so much of it. Says if the size changes.
   * A smaller picture helps the chip only. When the code is what takes long, the size stays.
   */
  picture(gap: number, chip: number | null, code: number): boolean {
    if (this.isFixed || gap > TUNING.stop || this.wait-- > 0) return false;
    // Without the chip's own time only the gap tells.
    this.seen.push({ gap, cost: chip ?? (code < TUNING.most ? gap : 0) });
    if (this.seen.length < TUNING.look) return false;
    const mean = this.seen.reduce((sum, s) => sum + s.gap, 0) / this.seen.length;
    const middle = this.seen.map((s) => s.cost).sort((a, b) => a - b)[TUNING.look >> 1]!;
    const was = this.now;
    this.rest();
    if (mean < TUNING.gap || middle <= TUNING.most || was <= TUNING.least) return false;
    const next = Math.min(was * Math.sqrt(TUNING.most / middle), was - TUNING.step);
    this.known.set(this.shot, Math.max(TUNING.least, next));
    return true;
  }
}
