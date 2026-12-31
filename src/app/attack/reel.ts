/**
 * The takes of the attack one after another, without the time between them that the film spends inside the ships.
 * `VITE_REEL=1` builds the page this way, to judge the ships in motion.
 */
export const IS_REEL = import.meta.env.VITE_REEL === '1';

interface Part {
  shot: string;
  from: number;
  long: number;
}
export class Reel {
  /** When each take begins on the reel, in seconds. */
  private readonly starts: number[] = [];
  readonly end: number;

  constructor(private readonly parts: readonly Part[]) {
    let at = 0;
    for (const p of parts) {
      this.starts.push(at);
      at += p.long;
    }
    this.end = at;
  }

  /** Which take plays at a time of the reel, and the moment of the script it shows. */
  at(time: number): { shot: string; moment: number } {
    const i = Math.max(
      0,
      this.starts.findLastIndex((s) => time >= s),
    );
    const { shot, from, long } = this.parts[i]!;
    return { shot, moment: from + Math.min(long, Math.max(0, time - this.starts[i]!)) };
  }
}
