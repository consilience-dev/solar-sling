/** Which keys and controller buttons do what, and how the player changes that. */

export type KeyAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'rollLeft'
  | 'rollRight'
  | 'thrust'
  | 'boost'
  | 'dodge'
  | 'drift'
  | 'reverse'
  | 'back';

export type PadAction =
  | 'thrust'
  | 'boost'
  | 'dodge'
  | 'drift'
  | 'reverse'
  | 'back'
  | 'rollStick'
  | 'rollLeft'
  | 'rollRight';

/** Keys by their place on the keyboard, so that Shift and the layout do not change them. */
export type KeyBindings = Record<KeyAction, string[]>;
/** Buttons by their number in the browser's standard layout. */
export type PadBindings = Record<PadAction, number[]>;

/** What a game does besides flying, under names of its own. These keys and buttons cannot be bound to the ship. */
export interface Commands<C extends string = string> {
  keys: Readonly<Record<string, C>>;
  pad: Readonly<Record<number, C>>;
  /** Buttons that give a command and fly the ship too, such as the one that starts a flight from a card. */
  shared: Readonly<Record<number, C>>;
}

/**
 * Ctrl, Option, Command and the like are left out on purpose: with a letter they close the tab or switch
 * desktops, and a page can stop neither.
 */
const UNUSABLE = /^(Control|Alt|Meta|OS|Fn|Escape|Tab|CapsLock|F\d)/;

export const DEFAULT_KEYS: Readonly<KeyBindings> = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  rollLeft: ['KeyQ'],
  rollRight: ['KeyE'],
  thrust: ['Space'],
  boost: ['ShiftLeft', 'ShiftRight'],
  dodge: ['KeyF', 'KeyJ'],
  drift: ['KeyV', 'KeyK'],
  reverse: ['KeyX', 'KeyL'],
  back: ['KeyB'],
};

/**
 * Two ways to roll that Rocket League players use. In both, right trigger or B held is thrust, since B is the
 * button a player holds to fly there, and the left trigger pushes back, as it does in a car. A, the jump, is the dodge.
 * X, the powerslide, is held to slide free. The right stick pressed in is the boost kick. The D-pad down goes back to
 * the last ring, out of the way of the hands in flight.
 */
export const PAD_PRESETS = {
  /** Each bumper rolls its own way, and the stick pressed in rolls with the stick. */
  bumpers: {
    thrust: [7, 1],
    boost: [11],
    dodge: [0],
    drift: [2],
    reverse: [6],
    back: [13],
    rollLeft: [4],
    rollRight: [5],
    rollStick: [10],
  },
  /** LB held rolls with the stick, the other bumper rolls one way. */
  free: {
    thrust: [7, 1],
    boost: [11],
    dodge: [0],
    drift: [2],
    reverse: [6],
    back: [13],
    rollLeft: [10],
    rollRight: [5],
    rollStick: [4],
  },
} as const satisfies Record<string, Readonly<Record<PadAction, readonly number[]>>>;
export type PadPreset = keyof typeof PAD_PRESETS;

/**
 * Buttons and keys were saved without the drift once, then without the reverse thruster, and then without the way back
 * to the last ring. What the presets were before the thruster, and where the new ones go for somebody who had changed them.
 */
const BEFORE = {
  presets: {
    bumpers: [
      {
        ...{ thrust: [7, 1], boost: [6], dodge: [0] },
        ...{ rollLeft: [4], rollRight: [5], rollStick: [2] },
      },
      {
        ...{ thrust: [7, 1], boost: [6], dodge: [0], drift: [2] },
        ...{ rollLeft: [4], rollRight: [5], rollStick: [10] },
      },
    ],
    free: [
      {
        ...{ thrust: [7, 1], boost: [6], dodge: [0] },
        ...{ rollLeft: [2], rollRight: [5], rollStick: [4] },
      },
      {
        ...{ thrust: [7, 1], boost: [6], dodge: [0], drift: [2] },
        ...{ rollLeft: [10], rollRight: [5], rollStick: [4] },
      },
    ],
  } satisfies Record<PadPreset, object[]>,
  /** The boost kick had the left trigger, which the reverse thruster needs for its travel. */
  boost: { was: 6, is: 11 },
  /** The first of these that are free. There are more than a player can have in use. */
  buttons: {
    drift: [2, 10, 13, 12, 11],
    reverse: [6, 7, 4, 5, 10, 13, 12, 11, 2, 1, 0],
    back: [13, 12, 10, 2, 11, 4, 5, 6, 7, 1, 0],
  },
  keys: {
    drift: ['KeyV', 'KeyK', 'KeyL', 'KeyB', 'KeyH', 'KeyZ', 'KeyU', 'KeyI', 'KeyO', 'KeyY'],
    reverse: ['KeyX', 'KeyL', 'KeyB', 'KeyH', 'KeyZ', 'KeyU', 'KeyI', 'KeyO', 'KeyY', 'KeyK'],
    back: ['KeyB', 'KeyH', 'KeyZ', 'KeyU', 'KeyI', 'KeyO', 'KeyY', 'KeyK', 'KeyL', 'KeyV'],
  },
};

/** The actions that came later, in that order. */
const LATER = ['drift', 'reverse', 'back'] as const;
type Later = (typeof LATER)[number];

const isRecord = (saved: unknown): saved is Record<string, unknown> =>
  typeof saved === 'object' && saved !== null && !Array.isArray(saved);

/** Gives what was saved before there were all of today's actions the first free places for the new ones. */
function withNew<C>(
  saved: unknown,
  defaults: Readonly<Record<Later, readonly C[]>>,
  places: Readonly<Record<Later, readonly C[]>>,
): unknown {
  if (!isRecord(saved)) return saved;
  const out = { ...saved };
  for (const action of LATER) {
    if (action in out) continue;
    const used = new Set(Object.values(out).flat());
    const free = places[action].filter((place) => !used.has(place));
    out[action] = free.slice(0, defaults[action].length);
  }
  return out;
}

export const padPreset = (preset: PadPreset): PadBindings =>
  copy<PadAction, number>(PAD_PRESETS[preset]);

type Bound<A extends string, C> = Record<A, C[]>;

function copy<A extends string, C>(from: Readonly<Record<A, readonly C[]>>): Bound<A, C> {
  const out = {} as Bound<A, C>;
  for (const action of Object.keys(from) as A[]) out[action] = [...from[action]];
  return out;
}

/** Puts `code` in one place of an action. Whoever had it gets the old one, so no action is left without. */
function rebind<A extends string, C>(
  from: Readonly<Bound<A, C>>,
  action: A,
  slot: number,
  code: C,
): Bound<A, C> {
  const out = copy<A, C>(from);
  const old = out[action][slot];
  if (old === undefined) return out;
  for (const other of Object.keys(out) as A[]) {
    out[other] = out[other].map((c) => (c === code ? old : c));
  }
  out[action][slot] = code;
  return out;
}

/** What was saved, if it is whole and every key or button has one meaning. Otherwise the defaults. */
function clean<A extends string, C>(
  saved: unknown,
  defaults: Readonly<Record<A, readonly C[]>>,
  isUsable: (code: unknown) => code is C,
): Bound<A, C> {
  const from = (saved ?? {}) as Partial<Record<A, unknown>>;
  const out = copy<A, C>(defaults);
  const seen = new Set<C>();
  for (const action of Object.keys(defaults) as A[]) {
    const codes = from[action];
    if (!Array.isArray(codes) || codes.length !== defaults[action].length) {
      return copy<A, C>(defaults);
    }
    for (const code of codes) {
      if (!isUsable(code) || seen.has(code)) return copy<A, C>(defaults);
      seen.add(code);
    }
    out[action] = [...codes];
  }
  return out;
}

export const copyKeys = (keys: Readonly<KeyBindings>): KeyBindings => copy<KeyAction, string>(keys);

export const canBind = (code: string, { keys }: Readonly<Commands>): boolean =>
  code !== '' && !(code in keys) && !UNUSABLE.test(code);

export const canBindPad = (button: number, { pad }: Readonly<Commands>): boolean =>
  Number.isInteger(button) && button >= 0 && !(button in pad);

export const bindKey = (
  keys: Readonly<KeyBindings>,
  action: KeyAction,
  slot: number,
  code: string,
  commands: Readonly<Commands>,
): KeyBindings => (canBind(code, commands) ? rebind(keys, action, slot, code) : copyKeys(keys));

export const bindPad = (
  pad: Readonly<PadBindings>,
  action: PadAction,
  slot: number,
  button: number,
  commands: Readonly<Commands>,
): PadBindings =>
  canBindPad(button, commands) ? rebind(pad, action, slot, button) : copy<PadAction, number>(pad);

export const cleanKeys = (saved: unknown, commands: Readonly<Commands>): KeyBindings =>
  clean(
    withNew(saved, DEFAULT_KEYS, BEFORE.keys),
    DEFAULT_KEYS,
    (c): c is string => typeof c === 'string' && canBind(c, commands),
  );

/** Somebody who never changed a preset gets it as it is now. */
const oldPreset = (saved: Readonly<Record<string, unknown>>): PadPreset | undefined =>
  (Object.keys(PAD_PRESETS) as PadPreset[]).find((name) =>
    BEFORE.presets[name].some((was) => {
      const actions = Object.entries(was);
      const isWhole = actions.length === Object.keys(saved).length;
      return isWhole && actions.every(([action, to]) => String(saved[action]) === String(to));
    }),
  );

export function cleanPad(saved: unknown, commands: Readonly<Commands>): PadBindings {
  let from = saved;
  if (isRecord(saved) && !('reverse' in saved)) {
    const { was, is } = BEFORE.boost;
    const canMove = canBindPad(is, commands);
    const preset = oldPreset(saved);
    if (preset && canMove) return padPreset(preset);
    const isFree = canMove && !Object.values(saved).flat().includes(is);
    if (isFree && String(saved.boost) === String(was)) from = { ...saved, boost: [is] };
  }
  const isUsable = (b: unknown): b is number => typeof b === 'number' && canBindPad(b, commands);
  const { drift, reverse, back } = BEFORE.buttons;
  const places = {
    drift: drift.filter(isUsable),
    reverse: reverse.filter(isUsable),
    back: back.filter(isUsable),
  };
  return clean<PadAction, number>(
    withNew(from, PAD_PRESETS.bumpers, places),
    PAD_PRESETS.bumpers,
    isUsable,
  );
}

/** Which preset these buttons are, or null when the player has changed them. */
export function presetOf(pad: Readonly<PadBindings>): PadPreset | null {
  const text = (p: Readonly<Record<PadAction, readonly number[]>>): string =>
    (Object.keys(PAD_PRESETS.bumpers) as PadAction[]).map((a) => p[a].join()).join('|');
  const names = Object.keys(PAD_PRESETS) as PadPreset[];
  return names.find((name) => text(PAD_PRESETS[name]) === text(pad)) ?? null;
}

const KEY_NAMES: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

/** The name on the cap, as on a US keyboard. */
export const keyName = (code: string): string =>
  KEY_NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

export type PadNames = 'xbox' | 'playstation';

const PAD_NAMES: Readonly<Record<PadNames, readonly string[]>> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS click', 'RS click'],
  playstation: [
    ...['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options'],
    ...['L3', 'R3'],
  ],
};
const PAD_ARROWS = ['pad up', 'pad down', 'pad left', 'pad right'];

export const padName = (button: number, names: PadNames): string =>
  [...PAD_NAMES[names], ...PAD_ARROWS][button] ?? `button ${button + 1}`;

/** One cap to show for an action: its name and the keys that light it. */
export interface Cap {
  name: string;
  codes: string[];
}

/** The caps that name an action. Arrow keys and the second Shift light the first cap and get none of their own. */
export function capsOf(codes: readonly string[]): Cap[] {
  const caps: Cap[] = [];
  for (const code of codes) {
    const name = keyName(code);
    const home = caps.find((c) => c.name === name) ?? (code.startsWith('Arrow') ? caps[0] : null);
    if (home) home.codes.push(code);
    else caps.push({ name, codes: [code] });
  }
  return caps;
}

/** The code of a controller button's cap, beside the codes of keys. */
export const padCode = (button: number): string => `pad${button}`;

export const padCapsOf = (buttons: readonly number[], names: PadNames): Cap[] =>
  buttons.map((b) => ({ name: padName(b, names), codes: [padCode(b)] }));
