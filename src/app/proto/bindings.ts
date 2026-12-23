/** Which keys and controller buttons do what, and how the player changes that. */

export type KeyAction =
  'up' | 'down' | 'left' | 'right' | 'rollLeft' | 'rollRight' | 'thrust' | 'boost' | 'dodge';

export type PadAction = 'thrust' | 'boost' | 'dodge' | 'rollStick' | 'rollLeft' | 'rollRight';

/** Keys by their place on the keyboard, so that Shift and the layout do not change them. */
export type KeyBindings = Record<KeyAction, string[]>;
/** Buttons by their number in the browser's standard layout. */
export type PadBindings = Record<PadAction, number>;

export type Command = 'camera' | 'engine' | 'again' | 'next' | 'frames' | 'tune' | 'mute';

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
  8: 'engine',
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
 * As in Rocket League: A dodge (its jump), B boost, right trigger thrust, and LB held turns the stick into a
 * roll. Rolling left and right on their own sit under the index fingers, so the thumbs stay free.
 */
export const DEFAULT_PAD: Readonly<PadBindings> = {
  thrust: 7,
  boost: 1,
  dodge: 0,
  rollStick: 4,
  rollLeft: 6,
  rollRight: 5,
};

export const KEY_ACTIONS = Object.keys(DEFAULT_KEYS) as KeyAction[];
export const PAD_ACTIONS = Object.keys(DEFAULT_PAD) as PadAction[];

export const copyKeys = (keys: Readonly<KeyBindings>): KeyBindings => {
  const out = {} as KeyBindings;
  for (const action of KEY_ACTIONS) out[action] = [...keys[action]];
  return out;
};

export const canBind = (code: string): boolean =>
  code !== '' && !(code in COMMANDS) && !UNUSABLE.test(code);

/** Puts `code` in one place of an action. Whoever had it gets the old key, so no action is left without. */
export function bindKey(
  keys: Readonly<KeyBindings>,
  action: KeyAction,
  slot: number,
  code: string,
): KeyBindings {
  const out = copyKeys(keys);
  const old = out[action][slot];
  if (old === undefined || !canBind(code)) return out;
  for (const other of KEY_ACTIONS) out[other] = out[other].map((c) => (c === code ? old : c));
  out[action][slot] = code;
  return out;
}

export function bindPad(
  pad: Readonly<PadBindings>,
  action: PadAction,
  button: number,
): PadBindings {
  const out = { ...pad };
  if (button in PAD_COMMANDS) return out;
  for (const other of PAD_ACTIONS) if (out[other] === button) out[other] = pad[action];
  out[action] = button;
  return out;
}

/** What was saved, if it is whole and every key and button has one meaning. Otherwise the defaults. */
export function cleanKeys(saved: unknown): KeyBindings {
  const from = (saved ?? {}) as Partial<Record<KeyAction, unknown>>;
  const out = {} as KeyBindings;
  const seen = new Set<string>();
  for (const action of KEY_ACTIONS) {
    const codes = from[action];
    if (!Array.isArray(codes) || codes.length !== DEFAULT_KEYS[action].length) {
      return copyKeys(DEFAULT_KEYS);
    }
    for (const code of codes) {
      if (typeof code !== 'string' || !canBind(code) || seen.has(code)) {
        return copyKeys(DEFAULT_KEYS);
      }
      seen.add(code);
    }
    out[action] = [...codes];
  }
  return out;
}

export function cleanPad(saved: unknown): PadBindings {
  const from = (saved ?? {}) as Partial<Record<PadAction, unknown>>;
  const out = { ...DEFAULT_PAD };
  const seen = new Set<number>();
  for (const action of PAD_ACTIONS) {
    const button = from[action];
    if (!Number.isInteger(button) || (button as number) < 0) return { ...DEFAULT_PAD };
    if ((button as number) in PAD_COMMANDS || seen.has(button as number)) return { ...DEFAULT_PAD };
    seen.add(button as number);
    out[action] = button as number;
  }
  return out;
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

const PAD_NAMES = [
  ...['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'left stick', 'right stick'],
  ...['pad up', 'pad down', 'pad left', 'pad right'],
];

export const padName = (button: number): string => PAD_NAMES[button] ?? `button ${button + 1}`;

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
