import { type Engine, KEY_CAPS } from './input';
import { type FlightReport, reportLine } from './results';
import { type CameraMode, type Settings, SLIDERS } from './tune';

const TUNING = {
  /** The speed ladder of the plan, as shares of light speed. */
  rungs: [0.9, 0.99, 0.999, 0.9999],
  /** Seconds a short message stays up. */
  toastSeconds: 2.4,
  /** Seconds the banner of a new rung stays up. */
  rungSeconds: 2,
};

const ENGINE_NAME: Record<Engine, string> = {
  rocket: 'Rocket League pointing',
  drive: 'Gravity drive',
};

const KEYS: Record<Engine, ReadonlyArray<readonly [keys: string, does: string]>> = {
  rocket: [
    ['W S', 'tip the nose (S lifts it)'],
    ['A D', 'swing the nose left and right'],
    ['Q E', 'roll'],
    ['Space', 'thrust along the nose, burns fuel'],
    ['Shift', 'boost: one hard kick'],
    ['F or J', 'dodge'],
  ],
  drive: [
    ['W A S D', 'push that way, burns fuel'],
    ['Space', 'push straight ahead'],
    ['Shift', 'boost: one hard kick'],
    ['F or J', 'dodge'],
  ],
};

const ENGINE_KEY = ['G', 'switch the way of pointing'] as const;

const CONTROLLER =
  'Controller, as in Rocket League: left stick aims, hold X to roll with it, LB and RB roll, ' +
  'RT thrust, B boost, A dodge, Y camera, Start flies again. Press any button to wake it.';

const OTHER_KEYS: ReadonlyArray<readonly [string, string]> = [
  ['C', 'camera'],
  ['R', 'fly again'],
  ['N', 'next course'],
  ['T', 'sliders'],
  ['M', 'sound on or off'],
];

/** The second question depends on whether both ways of pointing are on offer. */
const questions = (bothEngines: boolean): string[] => [
  'Does the ship carry its speed the way you meant?',
  bothEngines
    ? 'Which way of pointing is the game: Rocket League or the gravity drive?'
    : 'Is aiming by pitch, yaw and roll right, or too much?',
  'Is there enough in the way?',
  'Would you play that again right now?',
];

const HEADLINE = { arrived: 'Arrived', missed: 'Missed the gate', wrecked: 'Wrecked' } as const;

type Child = Node | string;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function keyRows(rows: ReadonlyArray<readonly [string, string]>): HTMLElement {
  const list = el('dl', 'keys');
  for (const [keys, does] of rows) list.append(el('dt', '', keys), el('dd', '', does));
  return list;
}

const atanh = (v: number): number => 0.5 * Math.log((1 + v) / (1 - v));

/** Share of the way from the rung below to the rung above, measured in rapidity as the ship gains it. */
export function ladder(speed: number): { next: number; share: number } {
  const next = TUNING.rungs.find((r) => speed < r) ?? TUNING.rungs.at(-1)!;
  const at = TUNING.rungs.indexOf(next);
  const below = at > 0 ? atanh(TUNING.rungs[at - 1]!) : 0;
  const share = (atanh(Math.min(speed, 0.99999)) - below) / (atanh(next) - below);
  return { next, share: Math.max(0, Math.min(1, share)) };
}

export function speedText(speed: number): string {
  const p = speed * 100;
  return `${p >= 99 ? p.toFixed(2) : p.toFixed(0)}%`;
}

export interface HudActions {
  start(): void;
  again(): void;
  next(): void;
  change(settings: Settings): void;
}

export interface Readout {
  /** Share of light speed. */
  speed: number;
  hull: number;
  hullOf: number;
  gates: number;
  gatesOf: number;
  engine: Engine;
}

/** Everything on the page that is not the picture: readouts, the two cards and the sliders. */
export class Hud {
  private readonly speed = el('div', 'speed-number');
  private readonly bar = el('div', 'speed-fill');
  private readonly rung = el('div', 'speed-rung');
  private readonly hull = el('div', 'hull');
  private readonly gates = el('div', 'gates');
  private readonly pointing = el('div', 'pointing');
  private readonly legend = el('div', 'legend');
  private readonly caps = new Map<string, HTMLElement>();
  private readonly capBox = el('div', 'caps');
  private readonly card = el('div', 'card');
  private readonly panel = el('div', 'panel');
  private readonly toastBox = el('div', 'toast');
  private readonly banner = el('div', 'banner');
  private readonly frames = el('div', 'frames');
  private readonly pause = el('div', 'pause', 'Paused. Press a key or click here to fly on.');
  private controllerOpen = false;
  private toastUntil = 0;
  private bannerUntil = 0;
  private lastRung = 0;
  private shownEngine: Engine | null = null;
  private last = '';

  constructor(
    root: HTMLElement,
    private settings: Settings,
    private readonly actions: HudActions,
    /** Offer the gravity drive beside Rocket League pointing. */
    private readonly bothEngines: boolean,
  ) {
    const speedBox = el(
      'div',
      'speed',
      this.speed,
      el('div', 'speed-caption', 'of light speed'),
      el('div', 'speed-bar', this.bar),
      this.rung,
    );
    const tune = el('button', 'tune-button', 'Sliders');
    tune.type = 'button';
    tune.addEventListener('click', () => this.togglePanel());
    root.append(
      speedBox,
      el('div', 'status', this.hull, this.gates, this.pointing),
      this.legend,
      this.capBox,
      this.banner,
      this.toastBox,
      this.frames,
      this.pause,
      tune,
      this.panel,
      this.card,
    );
    this.panel.hidden = true;
    this.card.hidden = true;
    this.frames.hidden = true;
    this.pause.hidden = true;
    for (const row of KEY_CAPS) {
      const line = el('div', 'cap-row');
      for (const [code, cap] of row) {
        const key = el('span', cap.length > 1 ? 'cap wide' : 'cap', cap);
        this.caps.set(code, key);
        line.append(key);
      }
      this.capBox.append(line);
    }
    this.buildPanel();
  }

  /** Lights the keys the page sees as held, so that a chord the keyboard cannot report shows at once. */
  showKeys(down: ReadonlySet<string>): void {
    for (const [code, key] of this.caps) key.classList.toggle('on', down.has(code));
  }

  get cardUp(): boolean {
    return !this.card.hidden;
  }

  update(r: Readonly<Readout>, now: number): void {
    const { next, share } = ladder(r.speed);
    const text = `${speedText(r.speed)}|${share.toFixed(3)}|${r.hull}|${r.gates}|${r.engine}`;
    if (text !== this.last) {
      this.last = text;
      this.speed.textContent = speedText(r.speed);
      this.bar.style.width = `${(share * 100).toFixed(1)}%`;
      this.rung.textContent = `next: ${speedText(next)}`;
      this.hull.replaceChildren(
        ...Array.from({ length: r.hullOf }, (_, i) => el('span', i < r.hull ? 'pip on' : 'pip')),
      );
      this.gates.textContent = `gates ${r.gates}/${r.gatesOf}`;
      this.pointing.textContent = this.bothEngines ? ENGINE_NAME[r.engine] : '';
    }
    if (r.engine !== this.shownEngine) {
      this.shownEngine = r.engine;
      this.legend.replaceChildren(keyRows(KEYS[r.engine]));
    }
    const rung = TUNING.rungs.filter((v) => r.speed >= v).length;
    if (rung > this.lastRung) {
      this.banner.textContent = `${speedText(TUNING.rungs[rung - 1]!)} of light speed`;
      this.bannerUntil = now + TUNING.rungSeconds;
    }
    this.lastRung = rung;
    this.banner.classList.toggle('up', now < this.bannerUntil);
    this.toastBox.classList.toggle('up', now < this.toastUntil);
  }

  showPause(paused: boolean): void {
    if (this.pause.hidden === paused) this.pause.hidden = !paused;
  }

  /** A new flight starts below the rungs again. */
  resetLadder(): void {
    this.lastRung = 0;
    this.bannerUntil = 0;
  }

  toast(text: string, now: number): void {
    this.toastBox.textContent = text;
    this.toastUntil = now + TUNING.toastSeconds;
  }

  showFrames(visible: boolean, mean = 0, worst = 0): void {
    this.frames.hidden = !visible;
    if (visible)
      this.frames.textContent = `${mean.toFixed(1)} ms mean · ${worst.toFixed(0)} ms worst`;
  }

  showStart(engine: Engine): void {
    const go = el('button', 'go', 'Click to fly');
    go.type = 'button';
    go.addEventListener('click', () => this.actions.start());
    this.card.replaceChildren(
      el('h1', '', 'Momentum flight'),
      el(
        'p',
        'lead',
        'Your ship keeps its speed and its drift until you push against them. ' +
          'Fly through the three speed gates, reach the far gate, and do not hit the rocks.',
      ),
      el('h2', '', this.bothEngines ? ENGINE_NAME[engine] : 'Keys'),
      keyRows(KEYS[engine]),
      keyRows(this.bothEngines ? [ENGINE_KEY, ...OTHER_KEYS] : OTHER_KEYS),
      el('p', 'small', CONTROLLER),
      go,
    );
    this.card.hidden = false;
    go.focus();
  }

  showResults(report: Readonly<FlightReport>, stars: readonly boolean[]): void {
    const line = reportLine(report);
    const text = el('textarea', 'line');
    text.readOnly = true;
    text.rows = 4;
    text.value = line;
    const copy = el('button', '', 'Copy');
    copy.type = 'button';
    copy.addEventListener('click', () => {
      text.select();
      navigator.clipboard?.writeText(line).then(
        () => {
          copy.textContent = 'Copied';
        },
        () => {
          copy.textContent = 'Select the text and copy it';
        },
      );
    });
    const again = el('button', 'go', 'Fly again (R)');
    again.type = 'button';
    again.addEventListener('click', () => this.actions.again());
    const next = el('button', '', 'Next course (N)');
    next.type = 'button';
    next.addEventListener('click', () => this.actions.next());
    const starNames = ['unhurt', 'all three gates', 'faster than you left'];
    const asked = el('ol', 'questions');
    for (const q of questions(this.bothEngines)) asked.append(el('li', '', q));
    this.card.replaceChildren(
      el('h1', '', HEADLINE[report.outcome]),
      el(
        'div',
        'stars',
        ...starNames.map((name, i) => el('span', stars[i] ? 'star on' : 'star', name)),
      ),
      el(
        'p',
        'lead',
        `${speedText(report.entrySpeed)} to ${speedText(report.endSpeed)} of light speed in ` +
          `${report.seconds.toFixed(1)} s, hit ${report.hits} ${report.hits === 1 ? 'time' : 'times'}.`,
      ),
      el('div', 'buttons', again, next),
      el('h2', '', 'Four questions, when you have flown enough'),
      asked,
      el('h2', '', 'This flight in numbers, to paste into the thread'),
      text,
      el('div', 'buttons', copy),
    );
    this.card.hidden = false;
    again.focus();
  }

  hideCard(): void {
    this.card.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  togglePanel(): void {
    this.panel.hidden = !this.panel.hidden;
  }

  /** The sliders follow a change made with a key. */
  setSettings(settings: Settings): void {
    this.settings = settings;
    this.buildPanel();
  }

  private change(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    this.actions.change(this.settings);
  }

  private buildPanel(): void {
    const rows: HTMLElement[] = [];
    const forController: HTMLElement[] = [];
    for (const s of SLIDERS) {
      const value = el('span', 'value', String(this.settings[s.key]));
      const input = el('input');
      input.type = 'range';
      input.min = String(s.min);
      input.max = String(s.max);
      input.step = String(s.step);
      input.value = String(this.settings[s.key]);
      input.id = `slider-${s.key}`;
      input.addEventListener('input', () => {
        value.textContent = input.value;
        this.change({ [s.key]: Number(input.value) });
      });
      // The arrow keys fly the ship, so a slider must not keep them.
      input.addEventListener('change', () => input.blur());
      const label = el('label', '', s.label, value);
      label.htmlFor = input.id;
      (s.controller ? forController : rows).push(
        el('div', 'row', label, input, el('small', '', s.hint)),
      );
    }
    if (this.bothEngines) {
      rows.push(
        this.choice<Engine>(
          'Pointing',
          this.settings.engine,
          [
            ['rocket', 'Rocket League'],
            ['drive', 'Gravity drive'],
          ],
          (engine) => this.change({ engine }),
        ),
      );
    }
    rows.push(
      this.choice<CameraMode>(
        'Camera',
        this.settings.camera,
        [
          ['target', 'on the gate'],
          ['ship', 'behind the ship'],
        ],
        (camera) => this.change({ camera }),
      ),
      this.tick('Invert pitch (W lifts the nose)', this.settings.invertPitch, (invertPitch) =>
        this.change({ invertPitch }),
      ),
      this.tick(
        'Turning fades as in Rocket League (slower to stop)',
        this.settings.classicTurning,
        (classicTurning) => this.change({ classicTurning }),
      ),
    );
    const fold = el('details', 'fold', el('summary', '', 'Controller'), ...forController);
    fold.open = this.controllerOpen;
    fold.addEventListener('toggle', () => {
      this.controllerOpen = fold.open;
    });
    this.panel.replaceChildren(...rows, fold);
  }

  private choice<T extends string>(
    label: string,
    now: T,
    options: ReadonlyArray<readonly [T, string]>,
    pick: (value: T) => void,
  ): HTMLElement {
    const buttons = options.map(([value, text]) => {
      const b = el('button', value === now ? 'on' : '', text);
      b.type = 'button';
      b.addEventListener('click', () => {
        pick(value);
        this.buildPanel();
      });
      return b;
    });
    return el('div', 'row', el('span', 'label', label), el('div', 'choice', ...buttons));
  }

  private tick(label: string, now: boolean, set: (value: boolean) => void): HTMLElement {
    const box = el('input');
    box.type = 'checkbox';
    box.checked = now;
    box.addEventListener('change', () => {
      set(box.checked);
      box.blur();
    });
    return el('label', 'row tick', box, label);
  }
}
