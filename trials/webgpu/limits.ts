/** Finds what makes frames late: the processor's part, the graphics part, or something outside this page. */
export const LIMITS = {
  /** A frame longer than this came late on a screen of 60 Hz, ms. */
  late: 20,
  /** From so many ms on, a part cannot be ready in time together with what else a browser does. */
  own: 12,
  card: 14,
};
export type Limit = 'processor' | 'graphics' | 'outside';

export class Limits {
  frames = 0;
  private readonly late: Record<Limit, number> = { processor: 0, graphics: 0, outside: 0 };
  private own = 0;
  private card = 0;

  /** One frame: how long it was, and what of it this page's code and the graphics card took, ms. */
  add(frame: number, own: number, card: number): void {
    this.frames++;
    this.own += own;
    this.card += card;
    if (frame <= LIMITS.late) return;
    this.late[
      card >= LIMITS.card && card >= own ? 'graphics' : own >= LIMITS.own ? 'processor' : 'outside'
    ]++;
  }

  /** What made most frames late, or null while hardly any are. */
  get worst(): Limit | null {
    const list = Object.entries(this.late) as [Limit, number][];
    const all = list.reduce((sum, [, n]) => sum + n, 0);
    if (all < Math.max(1, this.frames / 100)) return null;
    return list.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  }

  lines(megabytes: number): string[] {
    const n = Math.max(1, this.frames);
    const { processor, graphics, outside } = this.late;
    const all = processor + graphics + outside;
    const why = this.worst;
    return [
      `Per frame: processor ${(this.own / n).toFixed(1)} ms, graphics ${(this.card / n).toFixed(1)} ms`,
      `Late frames: ${((100 * all) / n).toFixed(1)}% (graphics ${graphics}, processor ${processor}, outside this page ${outside})`,
      `Held back by: ${why === null ? 'nothing much' : why === 'outside' ? 'something outside this page' : `the ${why}`}`,
      `This page's own graphics memory: about ${Math.round(megabytes)} MB`,
    ];
  }
}
