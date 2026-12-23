import {
  bindKey,
  bindPad,
  canBind,
  capsOf,
  copyKeys,
  DEFAULT_KEYS,
  DEFAULT_PAD,
  type KeyAction,
  type KeyBindings,
  keyName,
  PAD_COMMANDS,
  type PadAction,
  type PadBindings,
  padName,
} from './bindings';
import type { Engine } from './input';
import { type FlightReport, reportLine } from './results';
import { type CameraMode, type Picture, type Settings, SLIDERS } from './tune';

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

/** What the keys do, a row for each meaning. */
type Row = readonly [actions: readonly KeyAction[], does: string];
const ROLL: Row = [['rollLeft', 'rollRight'], 'roll'];
const BOOST: Row = [['boost'], 'boost: one hard kick'];
const DODGE: Row = [['dodge'], 'dodge'];

const flightRows = (engine: Engine, invertPitch: boolean): Row[] =>
  engine === 'rocket'
    ? [
        [['up', 'down'], invertPitch ? 'nose up and down' : 'nose down and up'],
        [['left', 'right'], 'nose left and right'],
        ROLL,
        [['thrust'], 'thrust along the nose, burns fuel'],
        BOOST,
        DODGE,
      ]
    : [
        [['up', 'left', 'down', 'right'], 'push that way, burns fuel'],
        [['thrust'], 'push straight ahead'],
        BOOST,
        DODGE,
      ];

/** Names for the list where keys and buttons are changed. */
const KEY_LABELS: ReadonlyArray<readonly [KeyAction, string]> = [
  ['up', 'Nose down (stick forward)'],
  ['down', 'Nose up (stick back)'],
  ['left', 'Nose left'],
  ['right', 'Nose right'],
  ['rollLeft', 'Roll left'],
  ['rollRight', 'Roll right'],
  ['thrust', 'Thrust'],
  ['boost', 'Boost'],
  ['dodge', 'Dodge'],
];

const PAD_LABELS: ReadonlyArray<readonly [PadAction, string]> = [
  ['thrust', 'Thrust'],
  ['boost', 'Boost'],
  ['dodge', 'Dodge'],
  ['rollStick', 'Hold to roll with the stick'],
  ['rollLeft', 'Roll left'],
  ['rollRight', 'Roll right'],
];

const ENGINE_KEY = ['G', 'switch the way of pointing'] as const;

const controllerText = (b: Readonly<PadBindings>): string =>
  `Controller, as in Rocket League: left stick aims, hold ${padName(b.rollStick)} to roll with it, ` +
  `${padName(b.rollLeft)} and ${padName(b.rollRight)} roll on their own, ${padName(b.thrust)} thrust, ` +
  `${padName(b.boost)} boost, ${padName(b.dodge)} dodge, Y camera, Menu flies again. ` +
  'Press any button to wake it.';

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

/** The flight's keys as caps with their meaning beside them. `lit` collects the caps with the keys that light them. */
function capRows(
  rows: readonly Row[],
  keys: Readonly<KeyBindings>,
  lit: Array<readonly [HTMLElement, readonly string[]]> = [],
): HTMLElement {
  const list = el('dl', 'keys');
  for (const [actions, does] of rows) {
    const caps = el('dt');
    for (const { name, codes } of actions.flatMap((a) => capsOf(keys[a]))) {
      const cap = el('span', 'cap', name);
      lit.push([cap, codes]);
      caps.append(cap);
    }
    list.append(caps, el('dd', '', does));
  }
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
  /** Asks for the next key or controller button, or stops asking. */
  listen(
    listener: { key?: (code: string) => void; button?: (button: number) => void } | null,
  ): void;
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
  private caps: Array<readonly [HTMLElement, readonly string[]]> = [];
  private readonly card = el('div', 'card');
  private readonly panel = el('div', 'panel');
  private readonly toastBox = el('div', 'toast');
  private readonly banner = el('div', 'banner');
  private readonly frames = el('div', 'frames');
  private readonly pause = el('div', 'pause', 'Paused. Press a key or click here to fly on.');
  /** Which folds of the panel are open, by their title. */
  private readonly open = new Set<string>();
  /** What is being bound right now, as `key thrust 0` or `pad boost`. */
  private binding = '';
  private bindingNote = '';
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
    this.buildPanel();
  }

  /** Lights the keys the page sees as held, so that a chord the keyboard cannot report shows at once. */
  showKeys(down: ReadonlySet<string>): void {
    for (const [cap, codes] of this.caps) {
      cap.classList.toggle(
        'on',
        codes.some((code) => down.has(code)),
      );
    }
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
      this.buildLegend(r.engine);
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

  private buildLegend(engine: Engine): void {
    const { keys, invertPitch } = this.settings;
    this.caps = [];
    this.legend.replaceChildren(capRows(flightRows(engine, invertPitch), keys, this.caps));
  }

  showPause(paused: boolean): void {
    if (this.pause.hidden === paused) this.pause.hidden = !paused;
  }

  /** A new flight starts below the rungs again. */
  resetLadder(): void {
    this.lastRung = 0;
    this.bannerUntil = 0;
  }

  toast(text: string, now: number, seconds: number = TUNING.toastSeconds): void {
    this.toastBox.textContent = text;
    this.toastUntil = now + seconds;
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
      el(
        'p',
        'lead',
        'The white ring shows where your drift is carrying you. Put it inside the green gate.',
      ),
      el('h2', '', this.bothEngines ? ENGINE_NAME[engine] : 'Keys'),
      capRows(flightRows(engine, this.settings.invertPitch), this.settings.keys),
      keyRows(this.bothEngines ? [ENGINE_KEY, ...OTHER_KEYS] : OTHER_KEYS),
      el('p', 'small', controllerText(this.settings.buttons)),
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
    this.stopListening();
    this.panel.hidden = !this.panel.hidden;
  }

  /** The sliders follow a change made with a key. */
  setSettings(settings: Settings): void {
    this.settings = settings;
    this.binding = '';
    this.actions.listen(null);
    this.buildPanel();
  }

  private change(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    this.actions.change(this.settings);
    if (this.shownEngine) this.buildLegend(this.shownEngine);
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
      this.choice<Picture>(
        'Picture',
        this.settings.picture,
        [
          ['high', 'high'],
          ['medium', 'medium, runs faster'],
        ],
        (picture) => this.change({ picture }),
      ),
      this.tick('Invert pitch (forward lifts the nose)', this.settings.invertPitch, (invertPitch) =>
        this.change({ invertPitch }),
      ),
      this.tick(
        'Turning fades as in Rocket League (slower to stop)',
        this.settings.classicTurning,
        (classicTurning) => this.change({ classicTurning }),
      ),
    );
    const { keys, buttons } = this.settings;
    const keyList = KEY_LABELS.map(([action, label]) =>
      this.bindRow(
        label,
        keys[action].map((code, slot) => [
          `key ${action} ${slot}`,
          keyName(code),
          () => this.waitForKey(action, slot),
        ]),
      ),
    );
    const buttonList = PAD_LABELS.map(([action, label]) =>
      this.bindRow(label, [
        [`pad ${action}`, padName(buttons[action]), () => this.waitForButton(action)],
      ]),
    );
    this.panel.replaceChildren(
      ...rows,
      this.fold(
        'Keys',
        el('small', 'note', this.bindingNote || 'Click a key, then press the new one.'),
        ...keyList,
        this.reset(() => this.change({ keys: copyKeys(DEFAULT_KEYS) })),
      ),
      this.fold(
        'Controller',
        ...forController,
        el('small', 'note', this.bindingNote || 'Click a button here, then press the new one.'),
        ...buttonList,
        this.reset(() => this.change({ buttons: { ...DEFAULT_PAD } })),
      ),
    );
  }

  private fold(title: string, ...children: HTMLElement[]): HTMLElement {
    const fold = el('details', 'fold', el('summary', '', title), ...children);
    fold.open = this.open.has(title);
    fold.addEventListener('toggle', () => {
      if (fold.open) this.open.add(title);
      else this.open.delete(title);
    });
    return fold;
  }

  private bindRow(
    label: string,
    bound: ReadonlyArray<readonly [id: string, name: string, wait: () => void]>,
  ): HTMLElement {
    const buttons = bound.map(([id, name, wait]) => {
      const isWaiting = id === this.binding;
      const b = el('button', isWaiting ? 'cap on' : 'cap', isWaiting ? 'press…' : name);
      b.type = 'button';
      b.addEventListener('click', () => {
        // A second click changes nothing and stops waiting.
        this.stopListening();
        if (isWaiting) return;
        this.binding = id;
        this.bindingNote = '';
        wait();
        this.buildPanel();
      });
      return b;
    });
    return el('div', 'bind', el('span', '', label), el('span', '', ...buttons));
  }

  private waitForKey(action: KeyAction, slot: number): void {
    this.actions.listen({
      key: (code) => {
        if (canBind(code)) this.change({ keys: bindKey(this.settings.keys, action, slot, code) });
        else this.bindingNote = `${keyName(code)} cannot be used for flying.`;
        this.endBinding();
      },
    });
  }

  private waitForButton(action: PadAction): void {
    this.actions.listen({
      button: (button) => {
        if (button in PAD_COMMANDS) {
          this.bindingNote = `${padName(button)} cannot be used for flying.`;
        } else this.change({ buttons: bindPad(this.settings.buttons, action, button) });
        this.endBinding();
      },
    });
  }

  private endBinding(): void {
    this.binding = '';
    this.buildPanel();
  }

  private stopListening(): void {
    this.actions.listen(null);
    if (!this.binding) return;
    this.endBinding();
  }

  private reset(back: () => void): HTMLElement {
    const b = el('button', 'reset', 'Back to the defaults');
    b.type = 'button';
    b.addEventListener('click', () => {
      this.stopListening();
      this.bindingNote = '';
      back();
      this.buildPanel();
    });
    return b;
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
