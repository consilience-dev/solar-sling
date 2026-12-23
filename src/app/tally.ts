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

  startRun(): void {
    this.counts = empty();
    tally.value = null;
  }

  events(events: readonly GameEvent[]): void {
    const { counts } = this;
    for (const e of events) {
      if (e.type === 'tetherRelease' && e.quality === 'perfect') counts.perfects++;
      else if (e.type === 'pickup') counts.pickups++;
      else if (e.type === 'ringPass' && e.clean) counts.cleanRings++;
      else if (e.type === 'demolish') counts.demolished++;
      else if (e.type === 'flowEnd') counts.flowSeconds += e.seconds;
    }
  }

  /** Hands the counts to the ending screen. */
  publish(): void {
    tally.value = { ...this.counts };
  }
}
