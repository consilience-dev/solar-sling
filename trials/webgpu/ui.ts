import type { Limit } from './limits';
import { METER, type Meter } from './meter';

const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  into: HTMLElement,
  name = '',
  text = '',
) => {
  const el = document.createElement(tag);
  el.className = name;
  el.textContent = text;
  into.append(el);
  return el;
};

export interface Choices {
  sharp(share: number | null): void;
  herd(count: number): void;
}

/** What stands over the picture: the frame rate, a few choices, and the result after ten minutes. */
export class Ui {
  private readonly rate: HTMLElement;
  private readonly slow: HTMLElement;
  private readonly size: HTMLElement;
  private readonly why: HTMLElement;
  private readonly clock: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly keys: HTMLElement;
  private card: HTMLElement | null = null;

  constructor(private readonly root: HTMLElement) {
    this.panel = make('section', root, 'panel');
    this.panel.setAttribute('aria-label', 'Frame rate');
    this.panel.hidden = true;
    this.rate = make('b', this.panel);
    this.slow = make('p', this.panel);
    this.size = make('p', this.panel);
    this.why = make('p', this.panel);
    this.clock = make('p', this.panel);
    this.bar = make('i', make('div', this.panel, 'bar'));
    this.keys = make('div', root, 'keys');
    this.keys.hidden = true;
  }

  /** A card with a heading and a text. It takes the place of the last one. */
  say(head: string, text: string): HTMLElement {
    this.card?.remove();
    this.card = make('section', this.root, 'card');
    make('h1', this.card, '', head);
    make('p', this.card, '', text);
    return this.card;
  }
  clear(): void {
    this.card?.remove();
    this.card = null;
  }

  begin(choices: Choices): void {
    this.clear();
    this.panel.hidden = this.keys.hidden = false;
    const choice = <T>(
      list: readonly (readonly [string, T])[],
      first: number,
      pick: (v: T) => void,
    ) => {
      const row = make('div', this.panel, 'row');
      const buttons = list.map(([name, value], i) => {
        const b = make('button', row, '', name);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(i === first));
        b.addEventListener('click', () => {
          for (const other of buttons) other.setAttribute('aria-pressed', String(other === b));
          b.blur();
          pick(value);
        });
        return b;
      });
    };
    choice<number | null>(
      [
        ['Sharpness: auto', null],
        ['Full', 1],
        ['Half', 0.5],
      ],
      0,
      (v) => choices.sharp(v),
    );
    choice(
      [
        ['6,000 animals', 6000],
        ['24,000', 24_000],
        ['None', 0],
      ],
      0,
      (v) => choices.herd(v),
    );
    this.hand(false);
  }

  hand(isByHand: boolean): void {
    this.keys.textContent = isByHand
      ? 'You fly. Arrows steer, W faster, S slower, T back to the tour, H hides all this.'
      : 'The ship flies a round trip by itself. Press an arrow key to fly, H hides all this.';
  }
  toggle(): void {
    this.panel.hidden = !this.panel.hidden;
    this.keys.hidden = this.panel.hidden;
  }

  show(meter: Meter, dots: string, why: Limit | null): void {
    const { mean, slow } = meter.now();
    this.rate.textContent = `${Math.round(mean)} fps`;
    this.rate.style.color = mean >= METER.rate * 0.96 ? 'var(--good)' : 'var(--bad)';
    this.slow.textContent = `slowest moments ${Math.round(slow)} fps`;
    this.size.textContent = `${dots}, ${Math.round(meter.sharp * 100)}% sharp`;
    this.why.textContent =
      why === null
        ? 'nothing holds it back'
        : `held back by ${why === 'outside' ? 'other programs' : `the ${why}`}`;
    const left = METER.minutes * 60 - meter.seconds;
    this.clock.textContent =
      left > 0
        ? `test ends in ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`
        : 'test done, the flight goes on';
    this.bar.style.width = `${Math.min(100, (meter.seconds / 60 / METER.minutes) * 100)}%`;
  }

  result(meter: Meter, about: readonly string[]): void {
    const { minutes } = meter;
    const line = (n: number) => {
      const m = minutes[n]!;
      return `Minute ${n + 1}: ${m.mean.toFixed(0)} fps, slowest ${m.slow.toFixed(0)}, ${Math.round(m.sharp * 100)}% sharp`;
    };
    const card = this.say(
      'The ten minutes are over',
      'Copy these lines into the chat. They say how fast it ran, and what each part costs.',
    );
    const text = [...about, ...minutes.map((_, n) => line(n))].join('\n');
    make('pre', card, '', text);
    const row = make('div', card, 'row');
    const copy = make('button', row, '', 'Copy');
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(text);
        copy.textContent = 'Copied';
      } catch {
        // The frame that the page lives in may not allow it. The lines can still be marked by hand.
        getSelection()?.selectAllChildren(card.querySelector('pre')!);
        copy.textContent = 'Marked, press Cmd+C';
      }
    });
    make('button', row, '', 'Fly on').addEventListener('click', () => this.clear());
  }
}
