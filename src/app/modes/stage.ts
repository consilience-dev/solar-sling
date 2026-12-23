import type { GameEvent } from '@/contracts';
import { DT } from '@/contracts';
import { pushEvents } from '@/ui';
import type { GameContext } from '../types';

const TUNING = {
  /** Seconds the last picture stays up after a stage ends, and after the ship is lost. */
  outroSeconds: 0.5,
  lossSeconds: 1.6,
};

/** What Transit and Cruise share: event forwarding, view loading and the short pause at the end. */
export class Stage {
  /** Events since the last rendered frame, for the view. */
  readonly events: GameEvent[] = [];
  private outroLeft = -1;
  private viewReady = false;
  private loading = false;
  private generation = 0;

  constructor(private readonly game: GameContext) {}

  load(view: Promise<void>): void {
    this.viewReady = false;
    this.loading = true;
    const generation = ++this.generation;
    const finish = (isReady: boolean) => {
      if (generation !== this.generation) return;
      this.viewReady = isReady;
      this.loading = false;
    };
    view.then(
      () => finish(true),
      (error) => {
        // Without a view the stage still runs, so the game never hangs.
        finish(false);
        this.game.deps.onError(error);
      },
    );
  }

  /** True until the view has loaded or failed to. */
  get isLoading(): boolean {
    return this.loading;
  }

  reset(): void {
    this.events.length = 0;
    this.outroLeft = -1;
  }

  /** Forwards the events of one tick to sound, messages, crew and time effects. */
  forward(events: readonly GameEvent[]): void {
    if (events.length === 0) return;
    const { audio, store, crew, loop } = this.game.deps;
    this.events.push(...events);
    audio.handleEvents(events);
    pushEvents(store, events);
    crew.events(events, this.game.session.spec);
    for (const e of events) {
      if (e.type === 'damage') loop.hitStop();
      else if (e.type === 'tetherRelease' && e.quality === 'perfect') loop.stretch();
    }
  }

  /** Call every tick once the sim has an outcome. Returns true on the tick the stage should close. */
  outro(isLoss: boolean): boolean {
    if (this.outroLeft < 0)
      this.outroLeft = Math.round((isLoss ? TUNING.lossSeconds : TUNING.outroSeconds) / DT);
    return this.outroLeft-- === 0;
  }

  /** Runs `draw` with the events collected so far, then forgets them. */
  draw(draw: (events: readonly GameEvent[]) => void): void {
    if (!this.viewReady) return;
    draw(this.events);
    this.events.length = 0;
  }
}
