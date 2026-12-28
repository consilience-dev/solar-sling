/** Lowers the size a shot is drawn at when its pictures take too long, and remembers it for the next time. */
export const TUNING = {
  least: 0.5,
  /** Over this many milliseconds a picture is too slow: measured on the chip and in code, or between two pictures. */
  most: 15,
  gap: 18.5,
  /** After a change it waits this many pictures, then looks at as many. So many of them must be late to count. */
  wait: 8,
  look: 9,
  late: 3,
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
  /**
   * A picture took this long, and the chip and the code needed so much of it. Says if the size changes.
   * A smaller picture helps the chip only. When the code is what takes long, the size stays.
   */
  picture(gap: number, chip: number | null, code: number): boolean {
    if (this.isFixed || this.wait-- > 0) return false;
    // Without the chip's own time only the gap tells, and it never falls below the screen's own rhythm.
    const cost = chip ?? (code < TUNING.most ? gap : 0);
    this.seen.push(gap > TUNING.gap ? cost : -1);
    if (this.seen.length < TUNING.look) return false;
    const late = this.seen.filter((s) => s >= 0).sort((a, b) => a - b);
    const middle = late[late.length >> 1] ?? 0;
    const was = this.now;
    this.rest();
    if (late.length < TUNING.late || middle <= TUNING.most || was <= TUNING.least) return false;
    const next = Math.min(was * Math.sqrt(TUNING.most / middle), was - TUNING.step);
    this.known.set(this.shot, Math.max(TUNING.least, next));
    return true;
  }
}
