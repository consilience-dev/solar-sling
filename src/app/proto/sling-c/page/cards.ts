import type { RunState } from '../types';
import { formatPercent, formatShort, RUNG_NAMES, rungsCrossed } from '../view/ladder';
import type { KeyNames } from './lessons';
import { canFill, toggleFullscreen } from './screen';

const STAR = '★';

const TUNING = {
  /** A press this soon after a card comes up was still meant for the ship, s. */
  guard: 0.6,
};

/** 67.32 s is 1:07.3. */
export function formatTime(seconds: number): string {
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const rest = tenths % 600;
  return `${Math.floor(tenths / 600)}:${String(Math.floor(rest / 10)).padStart(2, '0')}.${rest % 10}`;
}

type Cap = keyof KeyNames;

/** The start card, the pause, the stars between two systems, and the two ways a run ends. */
export class Cards {
  private readonly root = document.createElement('div');
  /** Skips the look around: the ship is already flying when the system comes up. */
  isFlyingStart = false;
  private age = 0;

  constructor(
    mount: HTMLElement,
    private readonly names: () => KeyNames,
    private readonly onStart: () => void,
    private readonly onResume: () => void,
  ) {
    this.root.className = 'cards';
    mount.append(this.root);
  }

  /** Presses the button of the card on show, for the hold key and a controller. */
  press(): void {
    if (this.age >= TUNING.guard) this.root.querySelector('button')?.click();
  }

  /** Keeps the names of the keys right when the player changes device. */
  frame(dt: number): void {
    this.age += dt;
    const names = this.names();
    for (const cap of this.root.querySelectorAll<HTMLElement>('kbd')) {
      const name = names[cap.dataset.key as Cap];
      if (cap.textContent !== name) cap.textContent = name;
    }
  }

  private show(...nodes: Node[]): void {
    this.age = 0;
    this.root.replaceChildren(...nodes);
    this.frame(0);
  }

  private cap(key: Cap): HTMLElement {
    const cap = document.createElement('kbd');
    cap.dataset.key = key;
    return cap;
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
      // The next press of the hold key is for the ship again.
      box.blur();
    });
    label.append(box, 'Flying start', this.cap('choose'));
    return label;
  }

  private card(
    title: string,
    body: readonly (string | HTMLElement)[],
    button: string,
    act: () => void,
  ): void {
    const veil = document.createElement('div');
    veil.className = 'veil';
    const card = document.createElement('section');
    card.className = 'card';
    const h1 = document.createElement('h1');
    h1.textContent = title;
    card.append(h1);
    for (const part of body) {
      if (typeof part !== 'string') {
        card.append(part);
        continue;
      }
      const p = document.createElement('p');
      p.textContent = part;
      card.append(p);
    }
    const go = document.createElement('button');
    go.type = 'button';
    go.append(button, this.cap('hold'));
    go.addEventListener('click', () => {
      go.disabled = true;
      act();
    });
    const foot = document.createElement('div');
    foot.className = 'foot';
    foot.append(go, this.flyingStart());
    if (canFill()) {
      const fill = document.createElement('button');
      fill.type = 'button';
      fill.className = 'quiet';
      fill.textContent = 'Full screen';
      fill.addEventListener('click', () => {
        toggleFullscreen();
        fill.blur();
      });
      foot.append(fill);
    }
    card.append(foot);
    veil.append(card);
    this.show(veil);
  }

  start(): void {
    this.card(
      'Get to the Diner at the centre of the galaxy.',
      ['The faster you arrive, the better the table.'],
      'Start',
      this.onStart,
    );
  }

  pause(): void {
    this.card('Paused', [], 'Go on', this.onResume);
  }

  private rows(rows: ReadonlyArray<readonly [string, string]>): HTMLElement {
    const list = document.createElement('dl');
    for (const [name, value] of rows) {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      list.append(dt, dd);
    }
    return list;
  }

  /** `best`: the shortest winning time of this session before this run, or null. */
  won(run: RunState, maxHull: number, best: number | null): void {
    const stars = run.stars.reduce((sum, n) => sum + n, 0);
    const isBest = best === null || run.seconds < best;
    const rows = this.rows([
      ['Your time', formatTime(run.seconds)],
      ['Best this session', isBest ? 'This one' : formatTime(best)],
      ['Hull left', `${run.hull} of ${maxHull}`],
      ['Stars', `${stars} of ${3 * run.stars.length}`],
    ]);
    this.card('LIGHT SPEED', [rows], 'Again', this.onStart);
  }

  lost(run: RunState): void {
    const crossed = rungsCrossed(run.topW);
    const stars = run.stars.reduce((sum, n) => sum + n, 0);
    const next = RUNG_NAMES[crossed];
    const rows: Array<[string, string]> = [
      ['Top speed', formatPercent(run.topW)],
      ['Time', formatTime(run.seconds)],
      ['Stars', `${stars} of ${3 * (run.stars.length + 1)}`],
    ];
    if (next !== undefined) rows.splice(1, 0, [`Short of ${next} by`, formatShort(run.topW)]);
    this.card('The ship broke up.', [this.rows(rows)], 'Again', this.onStart);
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
    this.show(veil);
  }

  /** The one line under the whole system before a start. */
  look(): void {
    const box = document.createElement('div');
    box.className = 'look';
    box.append(this.cap('hold'), ' to go');
    this.show(box);
  }

  hide(): void {
    this.root.replaceChildren();
  }
}
