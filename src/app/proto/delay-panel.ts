import { Recent, TapTest } from './delay';
import { el } from './dom';

const ms = (seconds: number): string => (seconds * 1000).toFixed(0);

/** The delay check: a square that answers a press in the frame that reads it, a tap test, and the frame figures. */
export class DelayPanel {
  readonly root = el('div', 'delay');
  private readonly press = el('div', 'square', 'press');
  private readonly flash = el('div', 'square', 'flash');
  private readonly figures = el('p', 'small');
  private readonly said = el('p', 'said');
  private readonly start = el('button', 'go', 'Tap ten times with the flash');
  private readonly frames = new Recent();
  private readonly waiting = new Recent();
  private readonly taps = new TapTest();
  private wasDown = false;
  private isAsked = false;

  constructor(done: () => void) {
    const close = el('button', '', 'Done (Esc)');
    close.type = this.start.type = 'button';
    close.addEventListener('click', done);
    this.start.addEventListener('click', () => {
      this.isAsked = true;
      // The next press is a tap, and no click on this button.
      this.start.blur();
    });
    this.root.hidden = true;
    this.root.append(
      el('h2', '', 'Delay check'),
      el('div', 'squares', this.press, this.flash),
      el(
        'p',
        'small',
        'The left square lights up in the very frame that reads a key, a button or the stick. Film your hand ' +
          'and the screen in slow motion and count the time between the two.',
      ),
      this.said,
      this.figures,
      el('div', 'buttons', this.start, close),
    );
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    this.root.hidden = false;
    this.frames.clear();
    this.waiting.clear();
    this.taps.stop();
    this.taps.offsets.length = 0;
    this.isAsked = false;
    // The key or click that opened it is no press.
    this.wasDown = true;
    this.said.textContent = 'Then tap any key or button in time with the right square.';
  }

  close(): void {
    this.root.hidden = true;
  }

  /** Once in each frame. `behind` is how many frames the graphics card has not finished. */
  update(isDown: boolean, dt: number, now: number, behind: number): void {
    const { taps, frames, waiting } = this;
    if (dt > 0) frames.add(dt);
    waiting.add(behind);
    if (this.isAsked) {
      this.isAsked = false;
      taps.start(now);
      this.said.textContent = 'Let it flash three times, then tap with it.';
    } else if (isDown && !this.wasDown && taps.isRunning) {
      taps.tap(now);
      this.said.textContent = this.wordsOf();
    }
    this.wasDown = isDown;
    this.press.classList.toggle('on', isDown);
    this.flash.classList.toggle('on', taps.isLit(now));
    const { mean, worst } = frames;
    if (mean > 0)
      this.figures.textContent =
        `${(1 / mean).toFixed(0)} frames a second, ${ms(mean)} ms each, worst ${ms(worst)} ms. ` +
        `Frames waiting at the graphics card: ${waiting.mean.toFixed(1)}, most ${waiting.worst}.`;
  }

  private wordsOf(): string {
    const { mean, left } = this.taps;
    if (mean === null) return left === 1 ? 'One more.' : `${left} more.`;
    const by = `${ms(Math.abs(mean))} ms ${mean < 0 ? 'before' : 'after'} the flash`;
    return `Your taps came ${by} on average. Do the same on another computer: the difference is the difference in delay.`;
  }
}
