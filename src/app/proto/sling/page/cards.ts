import type { RunState } from '../types';
import { formatPercent, RUNG_NAMES, rungsCrossed } from '../view/ladder';

const STAR = '★';

/** The start card, the stars between two systems, and the end card. */
export class Cards {
  private readonly root = document.createElement('div');
  /** Skips the look around: the ship is already flying when the system comes up. */
  isFlyingStart = false;

  constructor(
    mount: HTMLElement,
    private readonly onStart: () => void,
  ) {
    this.root.className = 'cards';
    mount.append(this.root);
  }

  /** Presses the button of the card on show, for a controller. */
  press(): void {
    this.root.querySelector('button')?.click();
  }

  /** Ticks or unticks the box, on whichever card shows it. */
  toggleFlyingStart(): void {
    this.isFlyingStart = !this.isFlyingStart;
    const box = this.root.querySelector<HTMLInputElement>('input');
    if (box) box.checked = this.isFlyingStart;
  }

  /** The box can be reached between systems too, so that both ways can be flown one after the other. */
  private flyingStart(): HTMLElement {
    const label = document.createElement('label');
    label.className = 'choice';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = this.isFlyingStart;
    box.addEventListener('change', () => {
      this.isFlyingStart = box.checked;
    });
    const key = document.createElement('kbd');
    key.textContent = 'F';
    label.append(box, 'Flying start', key);
    return label;
  }

  private card(title: string, lines: readonly string[], button: string, extra?: HTMLElement): void {
    const veil = document.createElement('div');
    veil.className = 'veil';
    const card = document.createElement('section');
    card.className = 'card';
    const h1 = document.createElement('h1');
    h1.textContent = title;
    card.append(h1);
    for (const line of lines) {
      const p = document.createElement('p');
      p.textContent = line;
      card.append(p);
    }
    if (extra) card.append(extra);
    const go = document.createElement('button');
    go.type = 'button';
    go.textContent = button;
    go.addEventListener('click', () => {
      go.disabled = true;
      this.onStart();
    });
    card.append(go, this.flyingStart());
    veil.append(card);
    this.root.replaceChildren(veil);
  }

  start(): void {
    this.card(
      'Get to the Diner at the centre of the galaxy.',
      ['The faster you arrive, the better the table.'],
      'Start',
    );
  }

  end(run: RunState): void {
    const list = document.createElement('dl');
    const crossed = rungsCrossed(run.topW);
    const stars = run.stars.reduce((sum, n) => sum + n, 0);
    const rows: Array<[string, string]> = [
      ['Top speed', formatPercent(run.topW)],
      ['Marks passed', crossed > 0 ? RUNG_NAMES.slice(0, crossed).join('  ') : 'None yet'],
      ['Stars', `${stars} of ${3 * (run.stars.length + 1)}`],
      ['Systems crossed', String(run.stars.length)],
    ];
    for (const [name, value] of rows) {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      list.append(dt, dd);
    }
    this.card('The ship broke up.', [], 'Again', list);
  }

  between(stars: number, from: number, to: number, stop: string): void {
    const veil = document.createElement('div');
    veil.className = 'veil';
    const box = document.createElement('div');
    box.className = 'between';
    const won = document.createElement('div');
    won.className = 'won';
    for (let i = 0; i < 3; i++) {
      const star = document.createElement('b');
      star.textContent = STAR;
      if (i < stars) star.className = 'on';
      won.append(star);
    }
    const strong = document.createElement('strong');
    strong.textContent = `In at ${formatPercent(from)}, out at ${formatPercent(to)}`;
    const next = document.createElement('span');
    next.textContent = `On to ${stop}`;
    box.append(won, strong, next, this.flyingStart());
    veil.append(box);
    this.root.replaceChildren(veil);
  }

  /** The one line under the whole system before a start. */
  look(key: string): void {
    const box = document.createElement('div');
    box.className = 'look';
    const cap = document.createElement('kbd');
    cap.textContent = key;
    box.append(cap, ' to go');
    this.root.replaceChildren(box);
  }

  hide(): void {
    this.root.replaceChildren();
  }
}
