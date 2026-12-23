import { Cinematic, type CinematicContext, type CinematicKind } from './cinematics';
import { Stagecraft } from './stagecraft';
import { Swoop, type SwoopKind, type SwoopOptions } from './swoop';

export type TransitionCue = 'transitionStart' | 'transitionEnd';

/** Plays the camera moves between the views and the cinematic cameras. Advances with `GameRenderer.render`. */
export class Transitions {
  readonly craft = new Stagecraft();
  /** Every transition becomes a short dissolve, and cinematic cameras stand almost still. */
  reducedMotion = false;
  /** Called when a swoop starts and when it is over, however it ends. For the sound. */
  onCue: ((cue: TransitionCue, kind: SwoopKind) => void) | null = null;

  /** While true, no simulation should tick. Cinematic cameras do not count: they follow an outcome. */
  get active(): boolean {
    return this.swoop !== null;
  }
  /** The swoop or cinematic that is playing, for shots and tests. */
  get swoop(): Swoop | null {
    const { current } = this.craft;
    return current instanceof Swoop ? current : null;
  }
  get cinema(): Cinematic | null {
    const { current } = this.craft;
    return current instanceof Cinematic ? current : null;
  }
  /** Freezes the current move. The picture keeps drawing. */
  get paused(): boolean {
    return this.craft.paused;
  }
  set paused(value: boolean) {
    this.craft.paused = value;
  }

  /**
   * Plays a swoop with the states that the views were last updated with. Safe to call before the
   * incoming view has loaded: the last picture stays until it is ready. The promise never rejects,
   * and resolves when the incoming view is on screen with its own camera.
   */
  play(kind: SwoopKind, options: SwoopOptions = {}): Promise<void> {
    if (!this.craft.stage || !this.craft.flight) return Promise.resolve();
    const swoop = new Swoop(this.craft, kind, { reducedMotion: this.reducedMotion, ...options });
    this.craft.start(swoop);
    this.onCue?.('transitionStart', kind);
    return swoop.done.then(() => this.onCue?.('transitionEnd', kind));
  }

  /**
   * Glides to the end within a quarter second. `now` ends it at once, also when no frames are drawn.
   * Does nothing when no swoop is playing.
   */
  skip(now = false): void {
    const { swoop } = this;
    if (now && swoop) this.craft.end(swoop.kind === 'depart');
    else swoop?.skip();
  }

  /** Starts a cinematic camera over the view that is on screen. It runs until `stop`. */
  cinematic(kind: CinematicKind, context: CinematicContext = {}): void {
    if (!this.craft.stage || !this.craft.flight) return;
    this.craft.start(new Cinematic(this.craft, kind, { calm: this.reducedMotion, ...context }));
  }

  /** Ends whatever is playing and returns to the plain views. */
  stop(): void {
    this.craft.end();
  }

  /** Call when a run starts, so that its first stage does not open on the last picture of the old one. */
  reset(): void {
    this.craft.forget();
  }
}
