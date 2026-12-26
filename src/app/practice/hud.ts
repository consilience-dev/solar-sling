import { type PadNames, padName } from '../controls/bindings';
import type { PadStatus } from '../controls/input';
import { el } from '../proto/dom';
import { ROWS, type Settings } from './settings';

const TUNING = {
  /** Words of what has just happened stay so long, s. */
  words: 5,
  /** The first words of a spot stay longer, s. */
  tell: 9,
  /** Without a controller for so long the page says what else to try, s. */
  patience: 6,
};

/** The standard numbers of the buttons that fly the ship. */
const BUTTONS = {
  thrust: 7,
  reverse: 6,
  boost: 11,
  dodge: 0,
  sling: 2,
  watch: 3,
  again: 8,
  panel: 9,
};
export type Move =
  | 'thrust'
  | 'reverse'
  | 'turn'
  | 'roll'
  | 'look'
  | 'watch'
  | 'boost'
  | 'dodge'
  | 'stop'
  | 'sling'
  | 'grab'
  | 'glide';

const stickName = (side: 'Left' | 'Right') => `${side} stick`;
const MOVES: ReadonlyArray<readonly [Move, (n: PadNames) => string, string]> = [
  ['thrust', (n) => padName(BUTTONS.thrust, n), 'push forward'],
  ['reverse', (n) => padName(BUTTONS.reverse, n), 'push backward'],
  ['turn', () => stickName('Left'), 'turn the nose'],
  ['roll', (n) => `${padName(4, n)} / ${padName(5, n)}`, 'roll'],
  ['look', () => stickName('Right'), 'look around'],
  ['watch', (n) => padName(BUTTONS.watch, n), 'lock camera on it'],
  ['boost', () => 'Press right stick', 'boost'],
  ['dodge', (n) => `${padName(BUTTONS.dodge, n)} + left stick`, 'dodge that way'],
  ['stop', (n) => `${padName(BUTTONS.dodge, n)} alone`, 'brake hard'],
  ['sling', (n) => `Hold ${padName(BUTTONS.sling, n)}`, 'swing, stick bends it'],
  ['grab', (n) => `Hold ${padName(BUTTONS.sling, n)} by the star`, 'circle it'],
  ['glide', () => 'Belly down on the hull', 'glide'],
];

/** Puts the names of the buttons into a line. */
export const fill = (line: string, names: PadNames): string =>
  line.replace(/\{(\w+)\}/g, (all, key: string) =>
    key in BUTTONS ? padName(BUTTONS[key as keyof typeof BUTTONS], names) : all,
  );

export interface Reading {
  speed: number;
  topSpeed: number;
  pull: number;
  dodge: number;
  heat: number;
}

class Gauge {
  readonly node: HTMLElement;
  private readonly number = el('b');
  private readonly bar = el('i');
  private readonly about = el('small');

  constructor(name: string, className: string) {
    this.node = el(
      'div',
      `gauge ${className}`,
      el('span', 'top', el('span', '', name), this.number),
      el('span', 'bar', this.bar),
      this.about,
    );
  }

  set(number: string, share: number, about: string): void {
    this.number.textContent = number;
    this.bar.style.transform = `scaleX(${Math.min(1, Math.max(0, share)).toFixed(3)})`;
    this.about.textContent = about;
  }
}

export class PracticeHud {
  private names: PadNames = 'xbox';
  private readonly moves = el('div', 'moves panel');
  private readonly rows = new Map<Move, HTMLElement>();
  private readonly speed = new Gauge('Speed', 'speed');
  private readonly pull = new Gauge("Star's pull", 'pull');
  private readonly dodge = new Gauge('Dodge', 'dodge');
  private readonly heat = new Gauge('Heat', 'heat');
  private readonly words = el('p', 'words');
  private readonly now = el('p', 'now');
  private readonly spot = el('p', 'spot panel');
  private readonly card = el('section', 'card panel');
  private readonly wake = el('p', 'wake');
  private readonly legend = el('div', 'legend');
  private readonly menu = el('section', 'menu panel');
  private readonly said = el('div', 'said', this.now, this.words);
  private readonly go = el('button', 'go', 'Fly');
  private left = 0;
  private waited = 0;
  private row = 0;
  isMenuOpen = false;
  isCardUp = true;

  constructor(
    root: HTMLElement,
    private readonly on: { go(): void; change(row: number, by: -1 | 1): void; close(): void },
  ) {
    const gauges = el('div', 'gauges panel', this.speed.node, this.pull.node, this.dodge.node);
    gauges.append(this.heat.node);
    this.heat.node.hidden = true;
    this.go.addEventListener('click', () => this.on.go());
    this.menu.hidden = true;
    this.said.hidden = true;
    root.append(this.moves, gauges, this.spot, this.said, this.card, this.menu);
    this.setNames('xbox');
  }

  private setNames(names: PadNames): void {
    this.names = names;
    this.rows.clear();
    this.moves.replaceChildren(
      ...MOVES.map(([move, button, does]) => {
        const line = el('p', '', el('kbd', '', button(names)), el('span', '', does));
        this.rows.set(move, line);
        return line;
      }),
    );
    const [again, panel] = [padName(BUTTONS.again, names), padName(BUTTONS.panel, names)];
    this.legend.replaceChildren(
      el(
        'p',
        '',
        el('i', 'mark white'),
        el('span', '', 'White circle: where you are really going'),
      ),
      el('p', '', el('i', 'mark orange'), el('span', '', 'Orange circle: where your nose points')),
      el(
        'p',
        '',
        el('i', 'mark blue'),
        el('span', '', 'Pale blue swirl: your hook, or the way to it'),
      ),
      el(
        'p',
        '',
        el('i', 'mark dots'),
        el('span', '', 'White dots: the way ahead if you change nothing'),
      ),
      el('p', '', el('kbd', '', 'D-pad left / right'), el('span', '', 'jump to another place')),
      el('p', '', el('kbd', '', again), el('span', '', 'start this place again')),
      el('p', '', el('kbd', '', panel), el('span', '', 'top speed and other settings')),
    );
    this.card.replaceChildren(
      el('h1', '', 'Practice flight'),
      el(
        'p',
        'lead',
        'A star, a station, some asteroids, a piece of hull. No goal, and nothing runs out.',
      ),
      this.legend,
      this.wake,
      this.go,
    );
  }

  /** Which controller there is, and on the card how to wake one. */
  showPad({ state, name, names }: PadStatus, dt: number): void {
    if (names !== this.names) this.setNames(names);
    this.waited = state === 'seen' ? 0 : this.waited + dt;
    const start = padName(0, this.names);
    const text =
      state === 'seen'
        ? `${name} found. Press ${start} to fly`
        : state === 'blocked'
          ? 'This browser does not let the page use a controller. Open the link in its own tab'
          : this.waited > TUNING.patience
            ? 'Still no controller. Click this page once, then press any button on it'
            : 'Press any button on your controller';
    if (this.wake.textContent !== text) this.wake.textContent = text;
    this.wake.classList.toggle('found', state === 'seen');
  }

  hideCard(): void {
    this.isCardUp = false;
    this.card.hidden = true;
    this.said.hidden = false;
  }

  goTo(name: string, tell: string): void {
    this.spot.replaceChildren(el('span', '', '◂'), el('b', '', name), el('span', '', '▸'));
    this.say(fill(tell, this.names), TUNING.tell);
  }

  say(words: string, seconds = TUNING.words): void {
    this.words.textContent = words;
    this.left = seconds;
  }

  /** The words of a place are done once its move begins. */
  hush(): void {
    this.left = 0;
  }

  /** What a button would do or does right now, above the words. */
  sayNow(line: string | null): void {
    const text = line ? fill(line, this.names) : '';
    if (this.now.textContent !== text) this.now.textContent = text;
  }

  /** Lit while it happens, and ticked from then on. */
  light(move: Move, isOn: boolean): void {
    const row = this.rows.get(move)!;
    row.classList.toggle('on', isOn);
    if (isOn) row.classList.add('done');
  }

  update({ speed, topSpeed, pull, dodge, heat }: Reading, dt: number): void {
    this.left = Math.max(0, this.left - dt);
    this.words.classList.toggle('gone', this.left === 0);
    this.speed.set(
      String(Math.round(speed)),
      speed / topSpeed,
      `Top speed is ${Math.round(topSpeed)}`,
    );
    const share = Math.round(100 * pull);
    this.pull.set(
      `${share}%`,
      pull,
      pull >= 1
        ? 'Stronger than your engine here'
        : share > 0
          ? 'Compared with your engine'
          : 'Too far away to feel it',
    );
    // It is there only near the star, which is the only thing that heats.
    this.heat.node.hidden = heat < 0.01;
    this.heat.set(`${Math.round(100 * heat)}%`, heat, 'From the star. At 100% you burn up');
    this.dodge.set(
      dodge >= 1 ? 'Ready' : `${Math.floor(100 * dodge)}%`,
      dodge,
      dodge >= 1 ? 'Comes back as you fly' : 'Coming back as you fly',
    );
  }

  openMenu(settings: Readonly<Settings>): void {
    this.isMenuOpen = true;
    this.menu.hidden = false;
    this.showMenu(settings);
  }

  closeMenu(): void {
    this.isMenuOpen = false;
    this.menu.hidden = true;
  }

  move(by: -1 | 1, settings: Readonly<Settings>): void {
    this.row = (this.row + by + ROWS.length) % ROWS.length;
    this.showMenu(settings);
  }

  get chosen(): number {
    return this.row;
  }

  showMenu(settings: Readonly<Settings>): void {
    const close = el('button', 'go', 'Back to flying');
    close.addEventListener('click', () => this.on.close());
    this.menu.replaceChildren(
      el('h1', '', 'Settings'),
      ...ROWS.map((row, i) => {
        const button = (text: string, by: -1 | 1) => {
          const node = el('button', '', text);
          node.setAttribute('aria-label', `${row.name}: ${by < 0 ? 'less' : 'more'}`);
          node.addEventListener('click', () => {
            this.row = i;
            this.on.change(i, by);
          });
          return node;
        };
        const slider = el('span', 'bar');
        if (row.share) {
          const fillBar = el('i');
          fillBar.style.transform = `scaleX(${row.share(settings).toFixed(3)})`;
          slider.append(fillBar);
        } else slider.classList.add('none');
        const line = el(
          'div',
          i === this.row ? 'row chosen' : 'row',
          el('span', 'name', row.name),
          slider,
          button('◂', -1),
          el('b', '', row.value(settings)),
          button('▸', 1),
        );
        return i === this.row && row.about(settings)
          ? el('div', '', line, el('small', '', row.about(settings)))
          : line;
      }),
      close,
      el(
        'small',
        'keys',
        `D-pad to choose and change. ${padName(BUTTONS.panel, this.names)} closes`,
      ),
    );
  }
}
