import type { RunState } from '../types';
import { formatPercent } from '../view/ladder';
import type { Knobs } from './knobs';
import { canFill, toggleFullscreen } from './screen';
import type { KeyNames } from './tour';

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

/** How the player wants to play. */
export interface Options {
  /** Skips the look around: the ship is already flying when the system comes up. */
  isFlyingStart: boolean;
  /** Marks at the edge of the picture for what is out of it. */
  hasMarkers: boolean;
  /** Fuel to steer with. Without it the sling is the only way to turn. */
  hasEngine: boolean;
}
const CHOICES: ReadonlyArray<[keyof Options, string]> = [
  ['isFlyingStart', 'Flying start'],
  ['hasMarkers', 'Markers'],
  ['hasEngine', 'Engine: steer with fuel'],
];
/** Sliders run from a quarter to three times the usual, in percent. */
const SLIDER = { min: 25, max: 300, step: 25 };

/** The start card, the pause, the stars between two systems, and the end of a run. */
export class Cards {
  private readonly root = document.createElement('div');
  readonly options: Options = { isFlyingStart: false, hasMarkers: true, hasEngine: false };
  private age = 0;

  constructor(
    mount: HTMLElement,
    private readonly names: () => KeyNames,
    private readonly onStart: () => void,
    private readonly onResume: () => void,
    private readonly knobs: Knobs,
  ) {
    this.root.className = 'cards';
    mount.append(this.root);
  }

  /** Presses the button of the card on show, for the hold key and a controller. */
  press(): void {
    if (this.age >= TUNING.guard) this.root.querySelector('button')?.click();
  }

  get isOpen(): boolean {
    return this.root.childElementCount > 0;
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
    const { options } = this;
    options.isFlyingStart = !options.isFlyingStart;
    const box = this.root.querySelector<HTMLInputElement>('input[name=isFlyingStart]');
    if (box) box.checked = options.isFlyingStart;
  }

  private choice([name, text]: (typeof CHOICES)[number]): HTMLElement {
    const label = document.createElement('label');
    label.className = 'choice';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.name = name;
    box.checked = this.options[name];
    box.addEventListener('change', () => {
      this.options[name] = box.checked;
      if (name === 'hasEngine') this.root.querySelector('.tuning')?.replaceWith(this.tuning());
      // The next press of the hold key is for the ship again.
      box.blur();
    });
    label.append(box, text);
    if (name === 'isFlyingStart') label.append(this.cap('choose'));
    return label;
  }

  private choices(): HTMLElement {
    const box = document.createElement('div');
    box.className = 'choices';
    box.append(...CHOICES.map((c) => this.choice(c)));
    return box;
  }

  /** A drawer with one slider for each number that makes the game harder or easier. */
  private tuning(): HTMLElement {
    const drawer = document.createElement('details');
    drawer.className = 'tuning';
    const title = document.createElement('summary');
    title.textContent = 'Tuning';
    drawer.append(title);
    for (const { key, label } of this.knobs.list(this.options.hasEngine)) {
      const row = document.createElement('label');
      const name = document.createElement('span');
      name.textContent = label;
      const slider = document.createElement('input');
      Object.assign(slider, { type: 'range', ...SLIDER });
      slider.value = String(100 * this.knobs.scale(key));
      const value = document.createElement('output');
      const show = () => {
        value.textContent = `${slider.value}%`;
      };
      slider.addEventListener('input', () => {
        this.knobs.set(key, Number(slider.value) / 100);
        show();
      });
      slider.addEventListener('change', () => slider.blur());
      show();
      row.append(name, slider, value);
      drawer.append(row);
    }
    return drawer;
  }

  private card(
    title: string,
    body: readonly (string | HTMLElement)[],
    button: string,
    act: () => void,
    /** Beside the picture instead of over it. */
    isAside = false,
  ): void {
    const veil = document.createElement('div');
    veil.className = isAside ? 'aside' : 'veil';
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
    foot.append(go);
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
    card.append(foot, this.choices(), this.tuning());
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
    const over = document.createElement('button');
    over.type = 'button';
    over.className = 'quiet';
    over.textContent = 'Start over';
    over.addEventListener('click', () => this.onStart());
    this.card('Paused', [], 'Go on', this.onResume, true);
    this.root.querySelector('.foot')!.append(over);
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
      ['Wrecks', String(run.wrecks)],
      ['Hull left', `${run.hull} of ${maxHull}`],
      ['Stars', `${stars} of ${3 * run.stars.length}`],
    ]);
    this.card('LIGHT SPEED', [rows], 'Again', this.onStart);
  }

  between(stars: number, from: number, to: number, note: string): void {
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
    next.textContent = note;
    box.append(won, strong, next, this.choice(CHOICES[0]!));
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
