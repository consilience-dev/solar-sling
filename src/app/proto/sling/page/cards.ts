import type { RunState } from '../types';
import { formatPercent, RUNG_NAMES, rungsCrossed } from '../view/ladder';

const STAR = '★';

/** The start card, the stars between two systems, and the end card. */
export class Cards {
  private readonly root = document.createElement('div');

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
    card.append(go);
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
    box.append(won, strong, next);
    veil.append(box);
    this.root.replaceChildren(veil);
  }

  /** Under the whole system before a start. */
  look(name: string, key: string): void {
    const box = document.createElement('div');
    box.className = 'look';
    const strong = document.createElement('strong');
    strong.textContent = name;
    const line = document.createElement('span');
    const cap = document.createElement('kbd');
    cap.textContent = key;
    line.append('Take a look around. ', cap, ' to go');
    box.append(strong, line);
    this.root.replaceChildren(box);
  }

  hide(): void {
    this.root.replaceChildren();
  }
}
