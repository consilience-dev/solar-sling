import type { CameraMode, FreeLooks, UpRule } from '@/render/momentum/camera';
import { ghosts } from '@/sim';
import {
  bindKey,
  bindPad,
  type Cap,
  canBind,
  canBindPad,
  capsOf,
  copyKeys,
  DEFAULT_KEYS,
  type KeyAction,
  keyName,
  type PadAction,
  type PadNames,
  type PadPreset,
  padCapsOf,
  padName,
  padPreset,
  presetOf,
} from '../controls/bindings';
import type { Device, Engine, PadStatus } from '../controls/input';
import type { Drills } from './coach';
import { AGAIN_BUTTON, COMMANDS, canBeAgain, commandsFor } from './commands';
import type { RaceResult, RivalLine } from './ghost-race';
import { type FlightReport, reportLine, timeText, uncounted } from './results';
import { type Picture, type Settings, SLIDERS, type Turning } from './tune';

const TUNING = {
  /** The speed ladder of the plan, as shares of light speed. */
  rungs: [0.9, 0.99, 0.999, 0.9999],
  /** Seconds a short message stays up. */
  toastSeconds: 2.4,
  /** The last seconds before the tow are counted down in large. */
  countdown: 20,
  /** Seconds the dodge line flashes after a skim. */
  flashSeconds: 1.2,
  /** How far the stick's dot moves in the legend, px. */
  stickTravel: 6,
  /** Seconds the banner of a new rung stays up. */
  rungSeconds: 2,
};

const ENGINE_NAME: Record<Engine, string> = {
  rocket: 'Rocket League pointing',
  drive: 'Gravity drive',
};

/** A row of the legend: its caps and what they do. A cap named `STICK` is drawn as the controller's stick. */
type Row = readonly [caps: readonly Cap[], does: string];
const STICK: Cap = { name: 'left stick', codes: [] };

const THRUST = 'thrust along the nose, burns fuel';
const DRIVE_THRUST = 'push straight ahead';
const BOOST = 'boost: one hard kick';
/** The legend shows after this whether it is ready. */
const DODGE = 'dodge a held way, or stall';

function keyboardRows({ engine, keys, invertPitch }: Readonly<Settings>): Row[] {
  const caps = (...actions: KeyAction[]): Cap[] => actions.flatMap((a) => capsOf(keys[a]));
  const kicks: Row[] = [
    [caps('boost'), BOOST],
    [caps('dodge'), DODGE],
  ];
  if (engine === 'drive') {
    return [
      [caps('up', 'left', 'down', 'right'), 'push that way, burns fuel'],
      [caps('thrust'), DRIVE_THRUST],
      ...kicks,
    ];
  }
  return [
    [caps('up', 'down'), invertPitch ? 'nose up and down' : 'nose down and up'],
    [caps('left', 'right'), 'nose left and right'],
    [caps('rollLeft', 'rollRight'), 'roll'],
    [caps('thrust'), THRUST],
    ...kicks,
  ];
}

function padRows({ engine, buttons, invertPitch }: Readonly<Settings>, names: PadNames): Row[] {
  const caps = (...actions: PadAction[]): Cap[] =>
    actions.flatMap((a) => padCapsOf(buttons[a], names));
  const kicks: Row[] = [
    [caps('boost'), BOOST],
    [caps('dodge'), DODGE],
  ];
  if (engine === 'drive') {
    return [[[STICK], 'push that way, burns fuel'], [caps('thrust'), DRIVE_THRUST], ...kicks];
  }
  return [
    [[STICK], invertPitch ? 'aim the nose, forward lifts it' : 'aim the nose, back lifts it'],
    [caps('rollLeft', 'rollRight'), 'air roll left and right'],
    [caps('rollStick'), 'hold to roll with the stick'],
    [caps('thrust'), THRUST],
    ...kicks,
  ];
}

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

const statusText = ({ state, name, standard }: Readonly<PadStatus>): string => {
  if (state === 'blocked') return 'This frame blocks controllers';
  if (state === 'none') return 'No controller seen. Press any button on it';
  return standard ? name : `${name}. If its buttons are mixed up, change them under Sliders`;
};

const CAMERA_DOES = 'camera: free, or on the ring ahead';

const otherButtons = (names: PadNames, again: number): Array<readonly [string, string]> => [
  [padName(3, names), CAMERA_DOES],
  ['right stick', 'look around'],
  [padName(again, names), 'fly again, at any time'],
  [padName(15, names), 'next course'],
  [padName(9, names), 'sliders'],
];

const OTHER_KEYS: ReadonlyArray<readonly [string, string]> = [
  ['C', CAMERA_DOES],
  ['R', 'fly again'],
  ['N', 'next course'],
  ['T', 'sliders'],
  ['M', 'sound on or off'],
];

const QUESTIONS = [
  'Do you feel you are in a space where you can go anywhere, stop, and come back?',
  'Does the ship turn the way a Rocket League car turns in the air?',
  'Would you fly that course again right now?',
];

const HEADLINE = {
  arrived: 'Arrived',
  towed: 'Out of time: towed to the gate',
  wrecked: 'Wrecked',
  flying: 'Still flying',
} as const;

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

/** Every frame, so it writes only what has changed. */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function keyRows(rows: ReadonlyArray<readonly [string, string]>): HTMLElement {
  const list = el('dl', 'keys');
  for (const [keys, does] of rows) list.append(el('dt', '', keys), el('dd', '', does));
  return list;
}

/** What lights up in the legend: the caps with the codes that light them, and the dot of the stick. */
interface Lights {
  caps: Array<readonly [HTMLElement, readonly string[]]>;
  dot: HTMLElement | null;
  dodge: HTMLElement | null;
}

function capRows(rows: readonly Row[], lights?: Lights): HTMLElement {
  const list = el('dl', 'keys');
  for (const [caps, does] of rows) {
    const box = el('dt');
    for (const cap of caps) {
      if (cap === STICK) {
        const dot = el('i');
        if (lights) lights.dot = dot;
        box.append(el('span', 'stick', dot));
        continue;
      }
      const node = el('span', 'cap', cap.name);
      lights?.caps.push([node, cap.codes]);
      box.append(node);
    }
    const text = el('dd', '', does);
    if (lights && does === DODGE) lights.dodge = text;
    list.append(box, text);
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
  /** Open space without rings, clock or score. */
  free(): void;
  change(settings: Settings): void;
  /** The ghosts of this course, and switching one on or off: false when it cannot be. */
  ghosts(): RivalLine[];
  toggleGhost(id: string): boolean;
  /** Takes a run code and says what became of it. */
  pasteRun(text: string): string;
  /** The last flight as a run code, or null. */
  runCode(): string | null;
  /** Asks for the next key or controller button, or stops asking. */
  listen(
    listener: { key?: (code: string) => void; button?: (button: number) => void } | null,
  ): void;
}

export interface Readout {
  /** The stream's share of light speed. */
  speed: number;
  /** The ship's own speed inside the stream, cu/s. */
  ownSpeed: number;
  seconds: number;
  secondsLeft: number;
  /** The tank is empty and the engine runs on its reserve. */
  isDry: boolean;
  /** Rings in the chain, and the seconds it still lives. */
  chain: number;
  chainLeft: number;
  hull: number;
  hullOf: number;
  gates: number;
  gatesOf: number;
  /** Rings taken that nobody needs. */
  bonus: number;
  engine: Engine;
  /** 1 is ready, less is how much of it has come back. */
  dodgeReady: number;
  /** It comes back by itself on the way. */
  dodgeRefills: boolean;
}

/** Everything on the page that is not the picture: readouts, the two cards and the sliders. */
export class Hud {
  private readonly speed = el('div', 'speed-number');
  private readonly bar = el('div', 'speed-fill');
  private readonly rung = el('div', 'speed-rung');
  private readonly hull = el('div', 'hull');
  private readonly gates = el('div', 'gates');
  private readonly own = el('div', 'own-speed');
  private readonly clock = el('div', 'clock');
  private readonly chain = el('div', 'chain');
  private readonly countdown = el('div', 'countdown');
  private readonly pointing = el('div', 'pointing');
  private readonly legend = el('div', 'legend');
  private lights: Lights = { caps: [], dot: null, dodge: null };
  private device: Device = 'keys';
  private readonly padLine = el('div', 'pad-line');
  private lastStatus = '';
  /** What is printed on the controller in use. */
  private printed: PadNames = 'xbox';
  private readonly promptBox = el('div', 'toast prompt');
  private prompted: 'dodge' | 'stall' | null = null;
  private readonly drills = el('div', 'drills');
  private lastDrills = '';
  private readonly gapBox = el('div', 'gap');
  private gapUntil = 0;
  private readonly ghostList = el('div');
  private lastGhosts = '';
  private flashUntil = 0;
  private readonly dodgeText = el('span');
  /** How much of the dodge has come back. */
  private readonly dodgeFill = el('i');
  private readonly dodgeBar = el('span', 'refill', this.dodgeFill);
  /** Writes the parts of the open card that name keys or buttons. */
  private fillCard: () => void = () => {};
  private readonly card = el('div', 'card');
  private readonly panel = el('div', 'panel');
  private readonly toastBox = el('div', 'toast');
  private readonly banner = el('div', 'banner');
  private readonly frames = el('div', 'frames');
  private readonly pause = el(
    'div',
    'pause',
    'Paused. Press a key or a button, or click here, to fly on.',
  );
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
    private readonly root: HTMLElement,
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
      this.own,
    );
    const tune = el('button', 'tune-button', 'Sliders');
    tune.type = 'button';
    tune.addEventListener('click', () => this.togglePanel());
    root.append(
      speedBox,
      el(
        'div',
        'status',
        this.hull,
        this.gates,
        this.chain,
        this.clock,
        this.pointing,
        this.padLine,
      ),
      this.legend,
      this.banner,
      this.countdown,
      this.toastBox,
      this.promptBox,
      this.drills,
      this.gapBox,
      this.frames,
      this.pause,
      tune,
      this.panel,
      this.card,
    );
    this.drills.hidden = true;
    this.panel.hidden = true;
    this.card.hidden = true;
    this.frames.hidden = true;
    this.pause.hidden = true;
    this.buildPanel();
  }

  /** Lights what the page sees as held, so that a chord the keyboard cannot report shows at once. */
  showKeys(down: ReadonlySet<string>, [x, y]: readonly [number, number]): void {
    for (const [cap, codes] of this.lights.caps) {
      cap.classList.toggle(
        'on',
        codes.some((code) => down.has(code)),
      );
    }
    const { dot } = this.lights;
    if (!dot) return;
    const travel = TUNING.stickTravel;
    dot.style.transform = `translate(${(x * travel).toFixed(1)}px, ${(y * travel).toFixed(1)}px)`;
  }

  /** Follows the device in use, and always says whether a controller is there. */
  showDevice(device: Device, status: Readonly<PadStatus>): void {
    const text = statusText(status);
    if (text === this.lastStatus && device === this.device) return;
    this.lastStatus = text;
    const isRenamed = status.state === 'seen' && status.names !== this.printed;
    if (isRenamed) this.printed = status.names;
    this.device = device;
    this.padLine.textContent = text;
    this.padLine.classList.toggle('on', status.state === 'seen');
    if (this.shownEngine) this.buildLegend();
    this.fillCard();
    if (isRenamed) this.buildPanel();
  }

  private names(): PadNames {
    const { padNames } = this.settings;
    return padNames === 'auto' ? this.printed : padNames;
  }

  private rows(): Row[] {
    return this.device === 'pad'
      ? padRows(this.settings, this.names())
      : keyboardRows(this.settings);
  }

  /** The button of the dodge and the stall, as it is printed on what the player holds. */
  private dodgeCap(): HTMLElement {
    const { keys, buttons } = this.settings;
    const isPad = this.device === 'pad';
    return el(
      'span',
      'cap on',
      isPad ? padName(buttons.dodge[0]!, this.names()) : keyName(keys.dodge[0]!),
    );
  }

  /** While it is up it takes the place of other messages. */
  prompt(move: 'dodge' | 'stall' | null): void {
    if (move === this.prompted) return;
    this.prompted = move;
    this.promptBox.classList.toggle('up', move !== null);
    if (move === null) return;
    const isPad = this.device === 'pad';
    if (move === 'dodge') {
      this.promptBox.replaceChildren(
        isPad ? 'Rock ahead. Stick aside and ' : 'Rock ahead. Hold a side and ',
        this.dodgeCap(),
        'to dodge',
      );
    } else {
      this.promptBox.replaceChildren(
        isPad ? 'Too fast for this ring. Let go of the stick and ' : 'Too fast for this ring. ',
        this.dodgeCap(),
        'to stall',
      );
    }
  }

  /** The three things to try in free flight, or nothing. */
  showDrills(done: Readonly<Drills['done']> | null): void {
    this.drills.hidden = done === null;
    if (!done) return;
    const isPad = this.device === 'pad';
    const now = `${Object.values(done).join()}|${isPad}|${this.names()}|${this.settings.keys.dodge[0]}|${this.settings.buttons.dodge[0]}`;
    if (now === this.lastDrills) return;
    this.lastDrills = now;
    const line = (isDone: boolean, ...text: Child[]): HTMLElement =>
      el('li', isDone ? 'done' : '', ...text);
    const hold = isPad ? 'hold the stick' : 'hold the keys';
    this.drills.replaceChildren(
      el('h2', '', 'Three things to try'),
      el(
        'ul',
        '',
        line(
          done.stop,
          isPad ? 'Let go of the stick and press ' : 'Press ',
          this.dodgeCap(),
          'with nothing else held, to brake hard',
        ),
        line(
          done.slide,
          `Slide sideways, ${hold} against it and press `,
          this.dodgeCap(),
          'to cut the slide',
        ),
        line(done.skim, 'Pass close by a rock, belly first, to get the dodge back'),
      ),
    );
  }

  flashDodge(now: number): void {
    this.flashUntil = now + TUNING.flashSeconds;
  }

  private showDodge({ dodgeReady, dodgeRefills }: Readonly<Readout>, now: number): void {
    const line = this.lights.dodge;
    if (!line) return;
    const isReady = dodgeReady >= 1;
    const state = isReady ? 'ready' : dodgeRefills ? '' : 'used';
    if (this.dodgeText.textContent !== state) this.dodgeText.textContent = state;
    if (!this.dodgeText.isConnected)
      line.replaceChildren(`${DODGE}: `, this.dodgeText, this.dodgeBar);
    this.dodgeBar.hidden = isReady || !dodgeRefills;
    this.dodgeFill.style.width = `${(dodgeReady * 100).toFixed(1)}%`;
    line.classList.toggle('ready', isReady);
    line.classList.toggle('flash', now < this.flashUntil);
  }

  get cardUp(): boolean {
    return !this.card.hidden;
  }

  update(r: Readonly<Readout>, now: number): void {
    const { next, share } = ladder(r.speed);
    const text = `${speedText(r.speed)}|${share.toFixed(3)}|${r.hull}|${r.gates}|${r.bonus}|${r.engine}`;
    if (text !== this.last) {
      this.last = text;
      this.speed.textContent = speedText(r.speed);
      this.bar.style.width = `${(share * 100).toFixed(1)}%`;
      this.rung.textContent = `next: ${speedText(next)}`;
      this.hull.replaceChildren(
        ...Array.from({ length: r.hullOf }, (_, i) => el('span', i < r.hull ? 'pip on' : 'pip')),
      );
      this.gates.textContent = `rings ${r.gates}/${r.gatesOf}${r.bonus ? ` +${r.bonus}` : ''}`;
      this.pointing.textContent = this.bothEngines ? ENGINE_NAME[r.engine] : '';
    }
    this.root.classList.toggle('free', r.gatesOf === 0);
    const reserve = r.isDry ? ' · reactor alone' : '';
    setText(this.own, `ship ${Math.round(r.ownSpeed / 5) * 5} cu/s${reserve}`);
    setText(this.clock, `${r.seconds.toFixed(0)} s`);
    setText(this.chain, r.chain > 0 ? `chain ×${r.chain} · ${Math.ceil(r.chainLeft)} s` : '');
    const isLate = r.secondsLeft < TUNING.countdown && r.secondsLeft > 0;
    setText(this.countdown, isLate ? `Tow in ${Math.ceil(r.secondsLeft)}` : '');
    if (r.engine !== this.shownEngine) {
      this.shownEngine = r.engine;
      this.buildLegend();
    }
    const rung = TUNING.rungs.filter((v) => r.speed >= v).length;
    if (rung > this.lastRung) {
      this.banner.textContent = `${speedText(TUNING.rungs[rung - 1]!)} of light speed`;
      this.bannerUntil = now + TUNING.rungSeconds;
    }
    this.lastRung = rung;
    this.banner.classList.toggle('up', now < this.bannerUntil);
    this.gapBox.classList.toggle('up', now < this.gapUntil);
    this.toastBox.classList.toggle(
      'up',
      now < this.toastUntil && !this.promptBox.classList.contains('up'),
    );
    this.showDodge(r, now);
  }

  /** The way into free flight, on both cards. */
  private freeButton(): HTMLButtonElement {
    const free = el('button', '', 'Free flight: three moves to try, no clock');
    free.type = 'button';
    free.addEventListener('click', () => this.actions.free());
    return free;
  }

  private buildLegend(): void {
    this.lights = { caps: [], dot: null, dodge: null };
    this.legend.replaceChildren(capRows(this.rows(), this.lights));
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
    const go = el('button', 'go');
    const controls = el('div');
    const pad = el('p', 'small');
    go.type = 'button';
    go.addEventListener('click', () => this.actions.start());
    this.card.replaceChildren(
      el('h1', '', 'Momentum flight'),
      el(
        'p',
        'lead',
        'You move freely: push to speed up, turn round and push to slow down, and go back for a ring you ' +
          'missed. Nothing slows you but your own engine, and a stall stops you.',
      ),
      el(
        'p',
        'lead',
        'Rings make the stream faster. Take every ring, then fly through the big gate. ' +
          'The white ring shows where your drift is carrying you.',
      ),
      el('h2', '', this.bothEngines ? ENGINE_NAME[engine] : 'Controls'),
      controls,
      pad,
      el('div', 'buttons', go, this.freeButton()),
      this.ghostBox(),
    );
    this.fillCard = () => {
      const isPad = this.device === 'pad';
      const others = isPad ? otherButtons(this.names(), this.settings.againButton) : OTHER_KEYS;
      controls.replaceChildren(
        capRows(this.rows()),
        keyRows(this.bothEngines && !isPad ? [ENGINE_KEY, ...others] : others),
      );
      pad.textContent = `Controller: ${this.lastStatus}.`;
      go.textContent = isPad ? `Press ${padName(0, this.names())} to fly` : 'Click to fly';
    };
    this.fillCard();
    this.card.hidden = false;
    go.focus();
  }

  /** How far behind or ahead of a ghost the ship was at a ring. The name may come from a stranger. */
  gap(text: string, isAhead: boolean, now: number): void {
    this.gapBox.textContent = text;
    this.gapBox.classList.toggle('ahead', isAhead);
    this.gapUntil = now + TUNING.toastSeconds;
  }

  /** The ghosts appear one by one while a card is up. */
  refreshGhosts(): void {
    if (!this.cardUp || !this.ghostList.isConnected) return;
    const lines = this.actions.ghosts();
    const now = JSON.stringify(lines);
    if (now === this.lastGhosts) return;
    this.lastGhosts = now;
    const isFull = lines.filter(({ isOn }) => isOn).length >= ghosts.MOST_GHOSTS;
    this.ghostList.replaceChildren(
      ...lines.map(({ id, name, color, seconds, missed, isOn, canRace, note }) => {
        const box = el('input');
        box.type = 'checkbox';
        box.checked = isOn;
        box.disabled = !canRace || (isFull && !isOn);
        box.addEventListener('change', () => {
          this.actions.toggleGhost(id);
          this.lastGhosts = '';
          this.refreshGhosts();
        });
        const dot = el('i', 'dot');
        dot.style.background = color;
        const time = `${seconds.toFixed(1)} s${missed > 0 ? `, ${missed} missed` : ''}`;
        return el('label', 'ghost', box, dot, el('span', '', name), el('small', '', note || time));
      }),
    );
  }

  /** Who flies along, and the way for a friend's flight in. */
  private ghostBox(): HTMLElement {
    const paste = el('input', 'line');
    paste.type = 'text';
    paste.placeholder = 'Paste a run code from a friend';
    const said = el('small', 'note');
    paste.addEventListener('input', () => {
      if (!paste.value.trim()) return;
      said.textContent = this.actions.pasteRun(paste.value);
      paste.value = '';
      // The keys fly the ship again.
      paste.blur();
      this.refreshGhosts();
    });
    this.lastGhosts = '';
    return el('div', 'ghosts', el('h2', '', 'Fly against'), this.ghostList, paste, said);
  }

  private copyButton(label: string, text: () => string | null): HTMLButtonElement {
    const copy = el('button', '', label);
    copy.type = 'button';
    copy.addEventListener('click', () => {
      const line = text();
      if (line === null) {
        copy.textContent = 'There is no flight to copy';
        return;
      }
      const failed = (): void => {
        copy.textContent = 'Select the text and copy it';
        const box = el('textarea', 'line');
        box.readOnly = true;
        box.value = line;
        copy.parentElement?.after(box);
        box.select();
      };
      if (!navigator.clipboard) failed();
      else
        navigator.clipboard.writeText(line).then(() => {
          copy.textContent = 'Copied';
        }, failed);
    });
    return copy;
  }

  showResults(
    report: Readonly<FlightReport>,
    stars: readonly boolean[],
    race: Readonly<RaceResult>,
  ): void {
    const line = reportLine(report);
    const text = el('textarea', 'line');
    text.readOnly = true;
    text.rows = 6;
    text.value = line;
    const again = el('button', 'go');
    again.type = 'button';
    again.addEventListener('click', () => this.actions.again());
    const next = el('button');
    next.type = 'button';
    next.addEventListener('click', () => this.actions.next());
    this.fillCard = () => {
      const isPad = this.device === 'pad';
      again.textContent = `Fly again (${isPad ? padName(0, this.names()) : 'R'})`;
      next.textContent = `Next course (${isPad ? padName(15, this.names()) : 'N'})`;
    };
    this.fillCard();
    const best = { ...race, missed: report.gatesOf - report.gates };
    const starNames = ['unhurt', 'every ring', `inside ${report.par.toFixed(0)} s`];
    const asked = el('ol', 'questions');
    for (const q of QUESTIONS) asked.append(el('li', '', q));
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
          `${report.seconds.toFixed(1)} s${report.outcome === 'arrived' ? `, ${timeText(report.seconds, report.par, uncounted(report) ? undefined : best)}` : '.'} Rings ${report.gates} of ${report.gatesOf}${report.bonus ? ` and ${report.bonus} extra` : ''}, ` +
          `gone back for ${report.goneBackFor}, longest chain ${report.longestChain}. Hit ${report.hits} ${report.hits === 1 ? 'time' : 'times'}, ` +
          `stalled ${report.stalls}. ${uncounted(report)}`,
      ),
      ...race.lines.map((said) => el('p', 'lead', said)),
      el('div', 'buttons', again, next, this.freeButton()),
      ...(this.actions.runCode() === null
        ? []
        : [el('div', 'buttons', this.copyButton('Copy run code', this.actions.runCode))]),
      this.ghostBox(),
      el('h2', '', 'Three questions, when you have flown enough'),
      asked,
      el('h2', '', 'This flight in numbers, to paste into the thread'),
      text,
      el(
        'div',
        'buttons',
        this.copyButton('Copy', () => line),
      ),
    );
    this.card.hidden = false;
    again.focus();
  }

  hideCard(): void {
    this.card.hidden = true;
    this.fillCard = () => {};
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
    if (this.shownEngine) this.buildLegend();
    this.fillCard();
  }

  private buildPanel(): void {
    const rows: HTMLElement[] = [];
    const forController: HTMLElement[] = [];
    const forDodge: HTMLElement[] = [];
    const forCamera: HTMLElement[] = [];
    const places = { controller: forController, dodge: forDodge, camera: forCamera };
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
      (s.fold ? places[s.fold] : rows).push(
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
      this.choice<Picture>(
        'Picture',
        this.settings.picture,
        [
          ['high', 'high'],
          ['medium', 'medium, runs faster'],
        ],
        (picture) => this.change({ picture }),
      ),
      this.tick(
        'Rings taken in quick succession are worth more',
        this.settings.ringChain,
        (ringChain) => this.change({ ringChain }),
      ),
      this.tick(
        'Stabiliser: while you thrust, the ship goes where it points. Slower, and cheaper on fuel',
        this.settings.stabiliser,
        (stabiliser) => this.change({ stabiliser }),
      ),
      this.tick('Invert pitch (forward lifts the nose)', this.settings.invertPitch, (invertPitch) =>
        this.change({ invertPitch }),
      ),
      this.choice<Turning>(
        'Turning',
        this.settings.turning,
        [
          ['auto', 'by device'],
          ['tidy', 'stops quickly'],
          ['classic', 'Rocket League'],
        ],
        (turning) => this.change({ turning }),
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
      this.bindRow(
        label,
        buttons[action].map((button, slot) => [
          `pad ${action} ${slot}`,
          padName(button, this.names()),
          () => this.waitForButton(action, slot),
        ]),
      ),
    );
    this.panel.replaceChildren(
      ...rows,
      this.fold(
        'Camera',
        this.choice<CameraMode>(
          'Looks',
          this.settings.camera,
          [
            ['ring', 'at the ring'],
            ['free', 'freely'],
          ],
          (camera) => this.change({ camera }),
        ),
        this.choice<FreeLooks>(
          'Free camera looks',
          this.settings.freeLooks,
          [
            ['nose', 'along the nose'],
            ['travel', 'along your travel'],
          ],
          (freeLooks) => this.change({ freeLooks }),
        ),
        this.roofChoice('Ring camera: up follows', 'ringRoof'),
        this.roofChoice('Free camera: up follows', 'freeRoof'),
        ...forCamera,
        this.tick('The stream rushes by at the edge', this.settings.edgeRush, (edgeRush) =>
          this.change({ edgeRush }),
        ),
      ),
      this.fold(
        'Dodge and stall',
        ...forDodge,
        this.tick('Rings give it back too', this.settings.gateReset, (gateReset) =>
          this.change({ gateReset }),
        ),
        this.tick(
          'A stall keeps the speed along the nose',
          this.settings.stallKeepsNose,
          (stallKeepsNose) => this.change({ stallKeepsNose }),
        ),
        this.choice<Settings['dodgeFrame']>(
          'Dodge goes along',
          this.settings.dodgeFrame,
          [
            ['ship', 'the ship'],
            ['screen', 'the screen'],
          ],
          (dodgeFrame) => this.change({ dodgeFrame }),
        ),
      ),
      this.fold(
        'Keys',
        el('small', 'note', this.bindingNote || 'Click a key, then press the new one.'),
        ...keyList,
        this.reset(() => this.change({ keys: copyKeys(DEFAULT_KEYS) })),
      ),
      this.fold(
        'Controller',
        this.choice<PadPreset | 'own'>(
          'Air roll',
          presetOf(buttons) ?? 'own',
          [
            ['bumpers', 'a bumper each way'],
            ['free', `hold ${padName(4, this.names())}, roll with stick`],
          ],
          (preset) => {
            if (preset === 'own') return;
            const next = padPreset(preset);
            const { againButton } = this.settings;
            this.change({
              buttons: next,
              againButton: canBeAgain(againButton, next) ? againButton : AGAIN_BUTTON,
            });
          },
        ),
        this.choice<Settings['padNames']>(
          'Button names',
          this.settings.padNames,
          [
            ['auto', 'by controller'],
            ['xbox', 'Xbox'],
            ['playstation', 'PlayStation'],
          ],
          (padNames) => this.change({ padNames }),
        ),
        this.tick('Rumble', this.settings.rumble, (rumble) => this.change({ rumble })),
        ...forController,
        el('small', 'note', this.bindingNote || 'Click a button here, then press the new one.'),
        ...buttonList,
        this.bindRow('Fly again', [
          [
            'pad again',
            padName(this.settings.againButton, this.names()),
            () => this.waitForAgain(),
          ],
        ]),
        this.reset(() => this.change({ buttons: padPreset('bumpers'), againButton: AGAIN_BUTTON })),
      ),
    );
  }

  private roofChoice(label: string, key: 'ringRoof' | 'freeRoof'): HTMLElement {
    return this.choice<UpRule>(
      label,
      this.settings[key],
      [
        ['galaxy', 'the galaxy'],
        ['gently', 'the roof, gently'],
        ['always', 'the roof, always'],
        ['never', 'nothing'],
      ],
      (rule) => this.change({ [key]: rule }),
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
        if (canBind(code, COMMANDS))
          this.change({ keys: bindKey(this.settings.keys, action, slot, code, COMMANDS) });
        else this.bindingNote = `${keyName(code)} cannot be used for flying.`;
        this.endBinding();
      },
    });
  }

  private waitForButton(action: PadAction, slot: number): void {
    const commands = commandsFor(this.settings.againButton);
    this.actions.listen({
      button: (button) => {
        if (canBindPad(button, commands)) {
          this.change({ buttons: bindPad(this.settings.buttons, action, slot, button, commands) });
        } else this.bindingNote = `${padName(button, this.names())} cannot be used for flying.`;
        this.endBinding();
      },
    });
  }

  private waitForAgain(): void {
    this.actions.listen({
      button: (againButton) => {
        if (canBeAgain(againButton, this.settings.buttons)) this.change({ againButton });
        else
          this.bindingNote = `${padName(againButton, this.names())} already does something else.`;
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
