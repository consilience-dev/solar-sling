/** Which keys and controller buttons do what, and how the player changes that. */

export type KeyAction =
  'up' | 'down' | 'left' | 'right' | 'rollLeft' | 'rollRight' | 'thrust' | 'boost' | 'dodge';

export type PadAction = 'thrust' | 'boost' | 'dodge' | 'rollStick' | 'rollLeft' | 'rollRight';

/** Keys by their place on the keyboard, so that Shift and the layout do not change them. */
export type KeyBindings = Record<KeyAction, string[]>;
/** Buttons by their number in the browser's standard layout. */
export type PadBindings = Record<PadAction, number[]>;

/** `go` starts a flight from a card and means nothing during one. */
export type Command = 'go' | 'camera' | 'engine' | 'again' | 'next' | 'frames' | 'tune' | 'mute';

/** Keys of the page itself. They stay where they are, so that there is always a way back. */
export const COMMANDS: Readonly<Record<string, Command>> = {
  KeyC: 'camera',
  KeyG: 'engine',
  KeyR: 'again',
  Enter: 'again',
  KeyN: 'next',
  KeyP: 'frames',
  KeyT: 'tune',
  KeyM: 'mute',
};

/** The controller's own fixed buttons. */
export const PAD_COMMANDS: Readonly<Record<number, Command>> = {
  3: 'camera',
  8: 'next',
  9: 'again',
};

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
};

/**
 * Two ways to roll that Rocket League players use. In both, right trigger or B held is thrust, since B is the
 * button a player holds to fly there; the left trigger is the boost kick and A, the jump, is the dodge.
 */
export const PAD_PRESETS = {
  /** Each bumper rolls its own way, and X held rolls with the stick. */
  bumpers: {
    thrust: [7, 1],
    boost: [6],
    dodge: [0],
    rollLeft: [4],
    rollRight: [5],
    rollStick: [2],
  },
  /** LB held rolls with the stick, the other bumper rolls one way. */
  free: {
    thrust: [7, 1],
    boost: [6],
    dodge: [0],
    rollLeft: [2],
    rollRight: [5],
    rollStick: [4],
  },
} as const satisfies Record<string, Readonly<Record<PadAction, readonly number[]>>>;
export type PadPreset = keyof typeof PAD_PRESETS;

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

export const canBind = (code: string): boolean =>
  code !== '' && !(code in COMMANDS) && !UNUSABLE.test(code);

export const canBindPad = (button: number): boolean =>
  Number.isInteger(button) && button >= 0 && !(button in PAD_COMMANDS);

export const bindKey = (
  keys: Readonly<KeyBindings>,
  action: KeyAction,
  slot: number,
  code: string,
): KeyBindings => (canBind(code) ? rebind(keys, action, slot, code) : copyKeys(keys));

export const bindPad = (
  pad: Readonly<PadBindings>,
  action: PadAction,
  slot: number,
  button: number,
): PadBindings =>
  canBindPad(button) ? rebind(pad, action, slot, button) : copy<PadAction, number>(pad);

export const cleanKeys = (saved: unknown): KeyBindings =>
  clean(saved, DEFAULT_KEYS, (c): c is string => typeof c === 'string' && canBind(c));

export const cleanPad = (saved: unknown): PadBindings =>
  clean<PadAction, number>(
    saved,
    PAD_PRESETS.bumpers,
    (b): b is number => typeof b === 'number' && canBindPad(b),
  );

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
