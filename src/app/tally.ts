import type { GameEvent } from '@/contracts';
import { type Tally, tally } from '@/ui/screens/ending';

const empty = (): Tally => ({
  perfects: 0,
  pickups: 0,
  cleanRings: 0,
  demolished: 0,
  flowSeconds: 0,
});

/** Counts what the run state does not keep, for the bill at the end. */
export class RunTally {
  private counts = empty();
  private isWhole = true;
  /** The counts before each moment of the present stage in which something was counted. */
  private past: { t: number; counts: Tally }[] = [];

  /** `isWhole` is false for a run that was continued: what it did before the reload was not counted. */
  startRun(isWhole = true): void {
    this.counts = empty();
    this.isWhole = isWhole;
    this.past = [];
    tally.value = null;
  }

  startStage(): void {
    this.past = [];
  }

  /** `t` is the clock of the stage. */
  events(events: readonly GameEvent[], t: number): void {
    const { counts } = this;
    if (events.length > 0) this.past.push({ t, counts: { ...counts } });
    for (const e of events) {
      if (e.type === 'tetherRelease' && e.quality === 'perfect') counts.perfects++;
      else if (e.type === 'pickup') counts.pickups++;
      else if (e.type === 'ringPass' && e.clean) counts.cleanRings++;
      else if (e.type === 'demolish') counts.demolished++;
      else if (e.type === 'flowEnd') counts.flowSeconds += e.seconds;
    }
  }

  /** The lesson took the stage back to `t`: what happened after it does not count. */
  rewind(t: number): void {
    while (this.past.length > 0 && this.past[this.past.length - 1]!.t > t)
      this.counts = this.past.pop()!.counts;
  }

  /** Hands the counts to the ending screen. */
  publish(): void {
    tally.value = this.isWhole ? { ...this.counts } : null;
  }
}
