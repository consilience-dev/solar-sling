import type { CameraMode, FreeLooks, UpRule } from '@/render/momentum/camera';
import { ghosts } from '@/sim';
import {
  createRaceDisplay,
  type FlightData,
  type Gap,
  type Notice,
  type Prompt,
  type ResultData,
} from '@/ui/race';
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
import type { Side } from './adapter';
import type { Drills, Move } from './coach';
import {
  AGAIN_BUTTON,
  COMMANDS,
  COURSE_BUTTONS,
  canBeAgain,
  commandsFor,
  HAS_SHIPS,
} from './commands';
import { courseTitle, SYSTEMS } from './courses';
import { DelayPanel } from './delay-panel';
import { type Child, el } from './dom';
import type { RivalLine } from './ghost-race';
import type { GhostWatch } from './ghost-watch';
import type { HandNames, LessonDesk } from './lessons';
import type { RowMove } from './row';
import { type Picture, type Settings, SLIDERS, type Turning } from './tune';
import { type WatchActions, WatchBar } from './watch-bar';
import { backPrompt } from './way-back';

const TUNING = {
  /** Stick travel that says that the hands do something. */
  stick: 0.3,
  /** The list of keys stays at least this long, s, so that the press that starts a flight does not fold it. */
  keysStay: 1,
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
const REVERSE = 'push back along the nose, half as hard';
const BOOST = 'boost: one hard kick';
const DODGE = 'dodge a held way, or stall';
const SWING = 'hold to swing round an anchor';

export function keyboardRows({ engine, keys, invertPitch }: Readonly<Settings>): Row[] {
  const caps = (...actions: KeyAction[]): Cap[] => actions.flatMap((a) => capsOf(keys[a]));
  const kicks: Row[] = [
    [caps('boost'), BOOST],
    [caps('dodge'), DODGE],
    [caps('drift'), SWING],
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
    [caps('reverse'), REVERSE],
    ...kicks,
  ];
}

export function padRows(
  { engine, buttons, invertPitch }: Readonly<Settings>,
  names: PadNames,
): Row[] {
  const caps = (...actions: PadAction[]): Cap[] =>
    actions.flatMap((a) => padCapsOf(buttons[a], names));
  const kicks: Row[] = [
    [caps('boost'), BOOST],
    [caps('dodge'), DODGE],
    [caps('drift'), SWING],
  ];
  if (engine === 'drive') {
    return [[[STICK], 'push that way, burns fuel'], [caps('thrust'), DRIVE_THRUST], ...kicks];
  }
  return [
    [[STICK], invertPitch ? 'aim the nose, forward lifts it' : 'aim the nose, back lifts it'],
    [caps('rollLeft', 'rollRight'), 'air roll left and right'],
    [caps('rollStick'), 'hold to roll with the stick'],
    [caps('thrust'), THRUST],
    [caps('reverse'), REVERSE],
    ...kicks,
  ];
}

/** For a ship that has none. */
export const withoutBoosts = (rows: Row[]): Row[] => rows.filter(([, does]) => does !== BOOST);

/** Names for the list where keys and buttons are changed. */
const KEY_LABELS: ReadonlyArray<readonly [KeyAction, string]> = [
  ['up', 'Nose down (stick forward)'],
  ['down', 'Nose up (stick back)'],
  ['left', 'Nose left'],
  ['right', 'Nose right'],
  ['rollLeft', 'Roll left'],
  ['rollRight', 'Roll right'],
  ['thrust', 'Thrust'],
  ['reverse', 'Reverse thruster'],
  ['boost', 'Boost'],
  ['dodge', 'Dodge'],
  ['drift', 'Sling, held'],
  ['back', 'Back to the last ring, held'],
];

const PAD_LABELS: ReadonlyArray<readonly [PadAction, string]> = [
  ['thrust', 'Thrust'],
  ['reverse', 'Reverse thruster'],
  ['boost', 'Boost'],
  ['dodge', 'Dodge'],
  ['drift', 'Sling, held'],
  ['back', 'Back to the last ring, held'],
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
  [padName(COURSE_BUTTONS.next, names), 'next course. In flight, hold it'],
  [padName(9, names), 'sliders'],
  ...(HAS_SHIPS ? [[padName(12, names), 'the next ship'] as const] : []),
];

const OTHER_KEYS: ReadonlyArray<readonly [string, string]> = [
  ['C', CAMERA_DOES],
  ['R', 'fly again'],
  ['N', 'next course'],
  ['T', 'sliders'],
  ['M', 'sound on or off'],
  ...(HAS_SHIPS
    ? ([
        ['1, 2, 3', 'the new ships'],
        ['0', "today's ship"],
      ] as const)
    : []),
];

function keyRows(rows: ReadonlyArray<readonly [string, string]>): HTMLElement {
  const list = el('dl', 'keys');
  for (const [keys, does] of rows) list.append(el('dt', '', keys), el('dd', '', does));
  return list;
}

function capRows(rows: readonly Row[]): HTMLElement {
  const list = el('dl', 'keys');
  for (const [caps, does] of rows) {
    const box = el('dt', '', ...caps.map(({ name }) => el('span', 'cap', name)));
    list.append(box, el('dd', '', does));
  }
  return list;
}

export interface HudActions {
  start(): void;
  again(): void;
  next(): void;
  /** Open space without rings, clock or score. */
  free(): void;
  /** The lessons, at the first that is still to be passed. */
  learn(): void;
  /** One of the systems of the race, by its number, and the first course with rings. */
  system(course: number): void;
  rings(): void;
  change(settings: Settings): void;
  /** The ghosts of this course, and switching one on or off: false when it cannot be. */
  ghosts(): RivalLine[];
  toggleGhost(id: string): boolean;
  /** Takes a run code and says what became of it. */
  pasteRun(text: string): Promise<string>;
  /** To watch another flight, by its id among the ghosts. */
  watch(id: string): void;
  /** The row of pickups: to try it, or to watch a pilot take it. */
  row(): void;
  watchRow(move: RowMove): void;
  /** The last flight as a run code, or null. */
  runCode(): string | null;
  /** Asks for the next key or controller button, or stops asking. */
  listen(
    listener: { key?: (code: string) => void; button?: (button: number) => void } | null,
  ): void;
}

export interface Readout {
  /** Of light speed. */
  lightShare: number;
  /** The ship's own speed inside the stream, cu/s. */
  ownSpeed: number;
  seconds: number;
  /** Seconds in it that going back to a ring has cost. */
  added: number;
  /** The tank is empty and the engine runs on its reserve. */
  isDry: boolean;
  hull: number;
  /** 0 where a ship cannot be wrecked. */
  hullOf: number;
  hits: number;
  /** Where the ship charges at a star. */
  charge: FlightData['charge'];
  crossing: FlightData['crossing'];
  gates: number;
  gatesOf: number;
  /** Share of the tank that is full. */
  fuel: number;
}

const RINGS_LEAD =
  'Push to speed up, and go back for a ring you missed. Rings make the stream faster. ' +
  'Take every ring, then fly through the big gate.';
/**
 * What the start card says of each system, by the name of its map, to a player who swings and thrusts with
 * `sling` and `thrust`, and has the gate on that side. */
const SYSTEM_LEADS: Readonly<
  Record<string, (sling: string, thrust: string, side: Side) => string>
> = {
  'The Lighthouse': () =>
    'A star the size of the Earth. Fly close to gather its light until the gate opens, then fly through. ' +
    'Your time is the arrival at the next star, and more light makes that trip shorter. Which way round is up to you.',
  'The Pair': (sling, thrust, side) =>
    `Gather light until the gate opens, then fly through. Lean ${side} until the nose is over the ${side} half of the ` +
    'white star, and keep it level: the gate opens sooner. ' +
    `At the white star, turn the nose ${side} past sideways, hold ${sling} and ${thrust}, ` +
    'and let go when the gate is ahead.',
  'The Bowl': (sling, _, side) =>
    'You come in too steep: lift the nose and burn until the scale beside the ship says ON THE RING. ' +
    `Hold ${sling} and the star swings you round. To leave, steer toward the arrow until the rim is clear, ` +
    `and let go when the white mark is on the gate, on the ${side}. The glowing middle of the whirlpool stops a ship.`,
  'The Furnace': (sling, _, side) =>
    'Most of the light here comes from two glowing rings on the star, and it fills you where you can see them. ' +
    'One more lap fills you further, and has to be flown out of. The next star is 31 light-years away. ' +
    `Lift the nose until the scale says ON THE RING, and hold ${sling}. To leave, steer toward the arrow until the rim ` +
    `is clear, and let go when the white mark is on the gate, on the ${side}.`,
};

/** Everything on the page that is not the picture: readouts, the two cards and the sliders. */
export class Hud {
  /** The display of the flight and the card at its end. */
  private readonly race: ReturnType<typeof createRaceDisplay>;
  private resultUp = false;
  private keysUp = false;
  private isTouched = false;
  private device: Device = 'keys';
  private lastStatus = '';
  /** What is printed on the controller in use. */
  private printed: PadNames = 'xbox';
  private prompted: Move | null = null;
  /** For watching another flight. */
  readonly watchBar = new WatchBar();
  readonly delay = new DelayPanel(() => this.closeDelay());
  private readonly drills = el('div', 'drills');
  private lastDrills = '';
  /** One on the start card and one among the sliders. */
  private readonly ghostLists = [el('div'), el('div')] as const;
  private lastGhosts = '';
  /** What a teaching line says, and until when. */
  private line = '';
  private lineUntil = 0;
  /** Why the last press did nothing, and until when that stays. */
  private refusal = '';
  private refusalUntil = 0;
  /** Writes the parts of the open card that name keys or buttons. */
  private fillCard: () => void = () => {};
  private readonly card = el('div', 'card');
  private readonly panel = el('div', 'panel');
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

  constructor(
    root: HTMLElement,
    private settings: Settings,
    private readonly actions: HudActions,
    /** Offer the gravity drive beside Rocket League pointing. */
    private readonly bothEngines: boolean,
    private readonly lessons: LessonDesk,
  ) {
    const { again, next, watch } = actions;
    this.race = createRaceDisplay(root, { again, next, watch });
    const tune = el('button', 'tune-button', 'Sliders');
    tune.type = 'button';
    tune.addEventListener('click', () => this.togglePanel());
    root.append(
      this.lessons.root,
      this.drills,
      this.frames,
      this.pause,
      this.watchBar.root,
      tune,
      this.panel,
      this.card,
      this.delay.root,
    );
    this.drills.hidden = true;
    this.panel.hidden = true;
    this.card.hidden = true;
    this.frames.hidden = true;
    this.pause.hidden = true;
    this.buildPanel();
  }

  /** In a lesson only its own words are on the screen. */
  isQuiet = false;
  /** The ship has boosts on this course. Without them the key for one is not listed. */
  hasBoosts = true;

  /** The first key or button for each hand that a lesson names. */
  handNames(): HandNames {
    const { keys, buttons, againButton } = this.settings;
    if (this.device === 'pad') {
      const names = this.names();
      const one = (button: number): string[] => [padName(button, names)];
      return {
        ...{ nose: ['stick'], side: ['stick'], right: ['stick →'] },
        ...{ thrust: one(buttons.thrust[0]!), sling: one(buttons.drift[0]!) },
        ...{ dodge: one(buttons.dodge[0]!), next: one(0), skip: one(0) },
        ...{ again: one(againButton), show: one(14) },
      };
    }
    const all = (...actions: KeyAction[]): string[] => actions.map((a) => keyName(keys[a][0]!));
    return {
      ...{ nose: all('up', 'left', 'down', 'right'), side: all('left', 'right') },
      ...{ right: all('right'), thrust: all('thrust'), sling: all('drift'), dodge: all('dodge') },
      ...{ next: ['N'], again: ['R'], show: ['O'], skip: ['Enter'] },
    };
  }

  /** The list of keys folds away at the first thing that the hands do. */
  showKeys(down: ReadonlySet<string>, [x, y]: readonly [number, number]): void {
    this.isTouched = down.size > 0 || Math.hypot(x, y) > TUNING.stick;
  }

  /** Follows the device in use, and always says whether a controller is there. */
  showDevice(device: Device, status: Readonly<PadStatus>): void {
    const text = statusText(status);
    if (text === this.lastStatus && device === this.device) return;
    this.lastStatus = text;
    const isRenamed = status.state === 'seen' && status.names !== this.printed;
    if (isRenamed) this.printed = status.names;
    this.device = device;
    if (this.keysUp) this.listKeys();
    this.fillCard();
    if (isRenamed) this.buildPanel();
  }

  /** What a button of the controller in use is called. */
  padNameOf(button: number): string {
    return padName(button, this.names());
  }

  private names(): PadNames {
    const { padNames } = this.settings;
    return padNames === 'auto' ? this.printed : padNames;
  }

  private rows(): Row[] {
    const rows =
      this.device === 'pad' ? padRows(this.settings, this.names()) : keyboardRows(this.settings);
    return this.hasBoosts ? rows : withoutBoosts(rows);
  }

  /** A button as it is printed on what the player holds. */
  private nameOf(action: 'dodge' | 'drift' | 'back' | 'thrust'): string {
    const { keys, buttons } = this.settings;
    return this.device === 'pad'
      ? padName(buttons[action][0]!, this.names())
      : keyName(keys[action][0]!);
  }

  private readonly capOf = (action: 'dodge' | 'drift'): HTMLElement =>
    el('span', 'cap on', this.nameOf(action));

  private target = 'this ring';
  private said: Prompt | null = null;
  /** What is other on a test page, for its start card. */
  testLine: string | null = null;
  private lost: Parameters<typeof backPrompt>[0] | null = null;

  /** The line of a sling goes where the nose leans, and now that is away from the target. */
  private isAstray = false;
  /** What the ship is about to hit. */
  private danger = 'Rock';

  /** While it is up it takes the place of a teaching line. */
  prompt(move: Move | null, isGate = false, isAstray = false, danger: string | null = null): void {
    // The words stay for a moment after the danger has gone by, and so does its name.
    if (danger) this.danger = danger[0] + danger.slice(1).toLowerCase();
    this.prompted = move;
    this.isAstray = isAstray;
    this.target = isGate ? 'the gate' : 'this ring';
  }

  /** The way back to the last ring, for as long as it is open. It comes before every other line. */
  offerBack(s: Parameters<typeof backPrompt>[0] | null): void {
    this.lost = s;
  }

  /** The button of the sling on the device in use. */
  slingName(): string {
    return this.nameOf('drift');
  }

  /** What the page itself has to say, before any other line, until it is null again. */
  say(line: string | null, isAlarm = false): void {
    this.said = line === null ? null : [isAlarm ? { alarm: line } : line];
  }

  private promptOf(now: number): Prompt | null {
    if (this.said) return this.said;
    if (this.lost?.offer) return backPrompt(this.lost, this.nameOf('back'));
    const isPad = this.device === 'pad';
    const cap = { key: this.nameOf('dodge') };
    if (this.prompted === 'dodge')
      return [
        `${this.danger} ahead. ${isPad ? 'Stick aside' : 'Hold a side'} and `,
        cap,
        ' to dodge',
      ];
    // The next line may be the very one that asked for the press.
    if (now < this.refusalUntil) return [this.refusal];
    if (this.prompted === 'sling' || this.prompted === 'costlySling')
      return [
        `Too fast for ${this.target}. ${this.isAstray ? 'Nose toward it, then hold ' : 'Hold '}`,
        { key: this.nameOf('drift') },
        this.prompted === 'sling' ? ' to swing round' : ' to swing, costs speed',
      ];
    if (this.prompted === 'stall')
      return [
        isPad
          ? `Too fast for ${this.target}. Let go of the stick and `
          : `Too fast for ${this.target}. `,
        cap,
        ' to stall',
      ];
    return now < this.lineUntil ? [this.line] : null;
  }

  /** How the player gives up a flight that has gone wrong, with the button of the device in use. */
  startsOver(): string {
    const { againButton } = this.settings;
    return `${this.device === 'pad' ? padName(againButton, this.names()) : 'R'} starts over`;
  }

  /**
   * The moves to try in free flight, or nothing. `row` counts the pickups taken where the row is flown. Once read,
   * a small window shows only the heading.
   */
  showDrills(
    done: Readonly<Drills['done']> | null,
    row: Readonly<{ taken: number; of: number }> | null = null,
    isRead = false,
  ): void {
    this.drills.hidden = done === null;
    this.drills.classList.toggle('read', isRead);
    if (!done) return;
    const isPad = this.device === 'pad';
    const now = `${Object.values(done).join()}|${isPad}|${this.names()}|${this.settings.keys.dodge[0]}|${this.settings.buttons.dodge[0]}|${this.settings.keys.drift[0]}|${this.settings.buttons.drift[0]}|${row?.taken}`;
    if (now === this.lastDrills) return;
    this.lastDrills = now;
    if (row) {
      this.drills.replaceChildren(...this.rowLines(done.row, row, isPad));
      return;
    }
    const line = (isDone: boolean, ...text: Child[]): HTMLElement =>
      el('li', isDone ? 'done' : '', ...text);
    const hold = isPad ? 'hold the stick' : 'hold the keys';
    const lines = [
      line(
        done.swing,
        'Hold ',
        this.capOf('drift'),
        ' to swing round an anchor. Let go when the white mark is where you want to go',
      ),
      line(
        done.stop,
        isPad ? 'Fly, then let go of the stick and press ' : 'Fly, then press ',
        this.capOf('dodge'),
        ' with nothing else held: the ship stops',
      ),
      line(
        done.aside,
        'Turn the nose sideways and press ',
        this.capOf('dodge'),
        ' again: a stall works against your travel, not your nose',
      ),
      line(
        done.slide,
        `Slide sideways, ${hold} against it and press `,
        this.capOf('dodge'),
        ' to cut the slide',
      ),
    ];
    this.drills.replaceChildren(
      el('h2', '', 'Moves to try'),
      el(
        'ul',
        '',
        ...lines,
        line(done.skim, 'Pass close by a rock, belly first, to get the dodge back'),
        line(done.row, 'Take a whole row of pickups that you meet from the side'),
      ),
      el('p', 'small', `The dodge comes back as you fly, sooner the faster you are.`),
      this.small('Try the row', () => this.actions.row()),
    );
  }

  /** What to do on the row, and how many pickups this try has taken. */
  private rowLines(
    isDone: boolean,
    { taken, of }: Readonly<{ taken: number; of: number }>,
    isPad: boolean,
  ): HTMLElement[] {
    const way = (move: RowMove, ...text: Child[]): HTMLElement =>
      el(
        'p',
        '',
        ...text,
        this.small('Watch', () => this.actions.watchRow(move)),
      );
    const again = isPad ? padName(this.settings.againButton, this.names()) : 'R';
    return [
      el('h2', isDone ? 'done' : '', `The row: ${taken} of ${of} pickups`),
      el('p', '', 'You drift across the row. Turning the nose along it is not enough.'),
      way(
        'stall',
        el('b', '', 'With a stall. '),
        'Drift to the first pickup. Just before it press ',
        this.capOf('dodge'),
        ` with ${isPad ? 'the stick let go' : 'no way held'}. Point along the row and thrust. `,
      ),
      way(
        'dodge',
        el('b', '', 'With a dodge, faster and harder. '),
        `At the first pickup ${isPad ? 'push the stick' : 'hold the keys'} against your drift, a little along the row, and press `,
        this.capOf('dodge'),
        ' Then thrust along the row. ',
      ),
      el('p', '', el('span', 'cap', again), ' starts over'),
      this.small('Back to free flight', () => this.actions.free()),
    ];
  }

  private small(text: string, does: () => void): HTMLButtonElement {
    const button = el('button', 'small', text);
    button.type = 'button';
    button.addEventListener('click', () => {
      // Space flies the ship, and must not press the button again.
      button.blur();
      does();
    });
    return button;
  }

  /** The card at the end is up. It has keys of its own. */
  get isResultUp(): boolean {
    return this.resultUp;
  }

  /** For a controller: the choice among its buttons, and the press. */
  move(step: 1 | -1): void {
    this.race.move(step);
  }

  press(): void {
    this.race.press();
  }

  /** Another flight takes the place of the player's, without a card. */
  watch(
    watch: GhostWatch,
    { name, canRace, shows }: Pick<RivalLine, 'name' | 'canRace' | 'shows'>,
    actions: WatchActions,
  ): void {
    this.hideCard();
    this.keysUp = false;
    this.race.keys(null);
    this.watchBar.open(watch, shows ? `${name} on ${shows}` : name, canRace, actions);
  }

  get cardUp(): boolean {
    return this.resultUp || !this.card.hidden;
  }

  update(r: Readonly<Readout>, now: number): void {
    const isRace = r.gatesOf > 0;
    this.race.update({
      speed: r.ownSpeed,
      rings: isRace ? { taken: r.gates, of: r.gatesOf } : null,
      seconds: isRace ? r.seconds : null,
      added: r.added,
      fuel: r.fuel,
      isReserve: r.isDry,
      hull: r.hull,
      hullOf: r.hullOf,
      hits: r.hits,
      charge: r.charge,
      crossing: r.crossing,
      lightShare: r.lightShare,
    });
    if (this.keysUp && this.isTouched && r.seconds > TUNING.keysStay) {
      this.keysUp = false;
      this.race.keys(null);
    }
    this.race.prompt(this.promptOf(now));
  }

  /** The way into free flight, on both cards. */
  private freeButton(): HTMLButtonElement {
    const free = el('button', '', 'Free flight: moves to try');
    free.type = 'button';
    free.addEventListener('click', () => this.actions.free());
    return free;
  }

  /** The way to the lessons, for somebody who has never flown. */
  private learnButton(): HTMLButtonElement {
    const learn = el('button', '', 'Learn to fly');
    learn.type = 'button';
    learn.addEventListener('click', () => this.actions.learn());
    return learn;
  }

  /** The lessons on the start card, on a page that offers them. */
  private wayToLessons(): HTMLElement[] {
    if (!this.lessons.isOffered) return [];
    const list = this.lessons.list();
    const learn = this.learnButton();
    learn.className = 'learn';
    list.prepend(learn);
    return [el('h2', '', 'New here? Nine short lessons'), list];
  }

  /** To a system of the race, by its name. */
  private systemButton(course: number, look = ''): HTMLButtonElement {
    const way = el('button', look, `Race ${courseTitle(course)}`);
    way.type = 'button';
    way.addEventListener('click', () => this.actions.system(course));
    return way;
  }

  private ringsButton(): HTMLButtonElement {
    const way = el('button', '', 'Ring courses: fly through rings');
    way.type = 'button';
    way.addEventListener('click', () => this.actions.rings());
    return way;
  }

  /** What came before the race, for practice: smaller, below the two systems. */
  private practice(isSystem: boolean): HTMLElement {
    const ways = [...(isSystem ? [this.ringsButton()] : []), this.freeButton()];
    return el(
      'div',
      'buttons practice',
      el('span', 'small', 'Practice from before the race:'),
      ...ways,
    );
  }

  /** The check lies over the flight, which waits meanwhile, but is still drawn: that is the load that counts. */
  private delayButton(): HTMLButtonElement {
    const check = el('button', 'wide', 'Check the delay from hand to screen');
    check.type = 'button';
    check.addEventListener('click', () => {
      check.blur();
      this.panel.hidden = true;
      this.delay.open();
    });
    return check;
  }

  closeDelay(): void {
    this.delay.close();
  }

  private listKeys(): void {
    this.keysUp = true;
    this.race.keys(
      this.rows().map(([caps, does]) => ({ keys: caps.map(({ name }) => name), does })),
    );
  }

  showPause(paused: boolean): void {
    if (this.pause.hidden === paused) this.pause.hidden = !paused;
  }

  /** Something that has just happened, for about two seconds. */
  notice(notice: Notice): void {
    if (this.isQuiet && notice.kind !== 'note' && notice.kind !== 'camera') return;
    this.race.notice(notice);
  }

  /** The same in a few words. With `seconds` it is a line that teaches, low in the middle, and stays so long. */
  toast(text: string, now: number, seconds?: number): void {
    if (seconds === undefined) this.race.notice({ kind: 'note', text });
    else if (!this.isQuiet) {
      this.line = text;
      this.lineUntil = now + seconds;
    }
  }

  /** Why a press did nothing, low in the middle, where the pilot looks: without words the button seems to be broken. */
  refuse(text: string, now: number, seconds: number): void {
    if (this.isQuiet) return;
    this.refusal = text;
    this.refusalUntil = now + seconds;
  }

  /** Ends a line that teaches, when it is up and no longer true. */
  takeBack(text: string): void {
    if (this.line === text) this.lineUntil = 0;
  }

  /** How far behind or ahead of a ghost the ship was at a ring. */
  ring(gap?: Gap): void {
    this.notice({ kind: 'ring', gap });
  }

  showFrames(visible: boolean, mean = 0, worst = 0): void {
    this.frames.hidden = !visible;
    if (visible)
      this.frames.textContent = `${mean.toFixed(1)} ms mean · ${worst.toFixed(0)} ms worst`;
  }

  /** `other` is the system that the card leads on to. `tip` is the map's own line on how to fly it well. It says "the trigger", and the card names the key instead. */
  showStart(engine: Engine, title: string, other: number, side: Side, tip?: string): void {
    const system = SYSTEM_LEADS[title];
    this.watchBar.hide();
    const go = el('button', 'go');
    const controls = el('div', 'controls');
    const pad = el('p', 'small');
    const lead = el('p', 'lead');
    const move = el('p', 'lead tip');
    move.hidden = !tip;
    const says = el('p', 'small');
    const test = el('p', 'test');
    test.hidden = !this.testLine;
    go.type = 'button';
    go.addEventListener('click', () => this.actions.start());
    this.card.replaceChildren(
      el('h1', '', system ? title : 'Momentum flight'),
      test,
      lead,
      move,
      says,
      ...this.wayToLessons(),
      el('h2', '', this.bothEngines ? ENGINE_NAME[engine] : 'Controls'),
      controls,
      pad,
      el('div', 'buttons main', go, this.systemButton(other, 'go')),
      this.practice(system !== undefined),
      this.ghostBox(0),
    );
    this.fillCard = () => {
      const isPad = this.device === 'pad';
      test.textContent = this.testLine?.replace('SLING', this.nameOf('drift')) ?? '';
      lead.textContent = system?.(this.nameOf('drift'), this.nameOf('thrust'), side) ?? RINGS_LEAD;
      move.textContent = tip?.replace('the trigger', this.nameOf('thrust')) ?? '';
      says.textContent = `The ship keeps its drift. Hold ${this.nameOf('drift')} to swing round an anchor without losing speed, and let go to fly on.`;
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
    this.race.show(false);
    this.openAtTop(go);
  }

  /** The ghosts appear one by one while a card is up. */
  refreshGhosts(): void {
    if (this.card.hidden && this.panel.hidden) return;
    const lines = this.actions.ghosts();
    const now = JSON.stringify(lines);
    if (now === this.lastGhosts) return;
    this.lastGhosts = now;
    const isFull = lines.filter(({ isOn }) => isOn).length >= ghosts.MOST_GHOSTS;
    this.ghostLists.forEach((list, place) => {
      list.replaceChildren(
        ...lines.map(({ id, name, color, seconds, missed, isOn, canRace, note, shows }) => {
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
          const row = el('label', 'ghost', box, dot, el('span', '', name));
          row.append(el('small', '', note || time));
          // Among the sliders a flight may be under way, which watching would end.
          if (place > 0) return row;
          const watch = el('button', '', shows ? `Watch ${shows}` : 'Watch');
          watch.type = 'button';
          watch.addEventListener('click', () => this.actions.watch(id));
          return el('div', 'ghost-row', row, watch);
        }),
      );
    });
  }

  /** The card opens at its headline, and Enter still presses `button`. */
  private openAtTop(button: HTMLButtonElement): void {
    this.card.scrollTop = 0;
    button.focus({ preventScroll: true });
  }

  /** Who flies along, and the way for a friend's flight in. */
  private ghostBox(place: 0 | 1): HTMLElement {
    const paste = el('input', 'line');
    paste.type = 'text';
    paste.placeholder = 'Paste a run code from a friend';
    const said = el('small', 'note');
    paste.addEventListener('input', () => {
      if (!paste.value.trim()) return;
      const code = paste.value;
      paste.value = '';
      void this.actions.pasteRun(code).then((words) => {
        said.textContent = words;
        this.refreshGhosts();
      });
      // The keys fly the ship again.
      paste.blur();
    });
    this.lastGhosts = '';
    return el('div', 'ghosts', el('h2', '', 'Fly against'), this.ghostLists[place], paste, said);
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

  showResult(result: ResultData): void {
    this.watchBar.hide();
    const isPad = this.device === 'pad';
    this.resultUp = true;
    this.race.result(result, {
      again: isPad ? padName(0, this.names()) : 'R',
      next: isPad ? '' : 'N',
    });
  }

  /** A flight begins. */
  hideCard(): void {
    this.watchBar.hide();
    this.card.hidden = true;
    this.resultUp = false;
    this.lineUntil = this.refusalUntil = 0;
    this.race.result(null);
    this.race.show(true);
    if (this.isQuiet) {
      this.keysUp = false;
      this.race.keys(null);
    } else this.listKeys();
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
    if (this.keysUp) this.listKeys();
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
      this.tick('The next ring says when you come too fast', this.settings.approach, (approach) =>
        this.change({ approach }),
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
          ['steady', 'steady'],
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
      ...(this.lessons.isOffered ? [this.learnButton()] : []),
      ...SYSTEMS.map((course) => this.systemButton(course)),
      this.ringsButton(),
      this.freeButton(),
      ...rows,
      this.delayButton(),
      this.fold(
        'Ghosts',
        this.ghostBox(1),
        this.copyButton('Copy run code of the last flight', this.actions.runCode),
      ),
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
        this.tick('A big world becomes down', this.settings.worldIsDown, (worldIsDown) =>
          this.change({ worldIsDown }),
        ),
        this.tick('Show the turning wheels', this.settings.wheels, (wheels) =>
          this.change({ wheels }),
        ),
        this.tick('Show a safe way round a star', this.settings.guide !== 'off', (isOn) =>
          this.change({ guide: isOn ? 'on' : 'off' }),
        ),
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
