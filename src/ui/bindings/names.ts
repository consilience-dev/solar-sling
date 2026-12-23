/** What the hints, the lessons and the controls screen call each key, button and stick. */
import type { Control } from '../tutorial/model';
import type { Bindings, Binds, ControlOptions, PadNames, Place } from './model';

/** What the player has in hand. Touch cannot be rebound. */
export type Device = 'desk' | 'pad' | 'touch';

const KEY_NAMES: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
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
  Mouse0: 'Left mouse',
  Mouse1: 'Middle mouse',
  Mouse2: 'Right mouse',
  Mouse3: 'Mouse back',
  Mouse4: 'Mouse forward',
  WheelUp: 'Wheel up',
  WheelDown: 'Wheel down',
};
const PAD_NAMES: Readonly<Record<PadNames, readonly string[]>> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS click', 'RS click'],
  playstation: [
    ...['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options'],
    ...['L3', 'R3'],
  ],
};
const PAD_ARROWS = ['D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'];
const STICKS = ['Left stick', 'Right stick'];
const TILTS = { '0-': '←', '0+': '→', '1-': '↑', '1+': '↓' } as Record<string, string>;

/** The name of one code. Keys are named as on a US keyboard. */
export function codeName(code: string, names: PadNames): string {
  const button = /^Pad(\d+)$/.exec(code);
  if (button) {
    const n = Number(button[1]);
    return [...PAD_NAMES[names], ...PAD_ARROWS][n] ?? `Button ${n + 1}`;
  }
  const axis = /^Axis(\d+)([+-])$/.exec(code);
  if (axis) {
    const n = Number(axis[1]);
    const stick = STICKS[n >> 1];
    return stick ? `${stick} ${TILTS[`${n % 2}${axis[2]}`]}` : `Axis ${n + 1} ${axis[2]}`;
  }
  return KEY_NAMES[code] ?? code.replace(/^(Key|Digit)(?=.$)/, '').replace(/^Numpad(?=.)/, 'Num ');
}

/** One key cap: a name, and the codes behind it. Both Shift keys together are one cap. */
export interface Cap {
  name: string;
  codes: readonly string[];
}

export function capsOf(codes: readonly string[], names: PadNames): Cap[] {
  const hasBothShifts = codes.includes('ShiftLeft') && codes.includes('ShiftRight');
  const caps: Cap[] = [];
  for (const code of codes) {
    if (hasBothShifts && code === 'ShiftRight') continue;
    if (hasBothShifts && code === 'ShiftLeft')
      caps.push({ name: 'Shift', codes: ['ShiftLeft', 'ShiftRight'] });
    else caps.push({ name: codeName(code, names), codes: [code] });
  }
  return caps;
}

const PLAYSTATION = /054c|playstation|dualshock|dualsense|sony/i;
const XBOX = /045e|xbox|xinput/i;
/** A PS4 controller calls itself just this in some browsers. */
const PLAIN_SONY = /^wireless controller/i;

/** Whose names a controller's buttons have, from the text the browser gives for it. */
export function namesForPad(id: string): PadNames {
  if (XBOX.test(id)) return 'xbox';
  return PLAYSTATION.test(id) || PLAIN_SONY.test(id) ? 'playstation' : 'xbox';
}

const TOUCH: Readonly<Record<Control, readonly string[]>> = {
  anchor: ['Finger down'],
  reel: ['Drag up or down'],
  steer: [],
  flightSteer: ['Drag'],
  boost: [],
  dodge: ['Double-tap'],
};

/** The actions behind each control that a lesson can ask for. */
export const CONTROL_PLACES: Readonly<Record<Control, readonly Place[]>> = {
  anchor: [{ scope: 'transit', action: 'anchor' }],
  reel: [
    { scope: 'transit', action: 'reelIn' },
    { scope: 'transit', action: 'reelOut' },
  ],
  steer: [
    { scope: 'transit', action: 'left' },
    { scope: 'transit', action: 'right' },
  ],
  flightSteer: [
    { scope: 'cruise', action: 'up' },
    { scope: 'cruise', action: 'left' },
    { scope: 'cruise', action: 'down' },
    { scope: 'cruise', action: 'right' },
  ],
  boost: [
    { scope: 'transit', action: 'boost' },
    { scope: 'cruise', action: 'boost' },
  ],
  dodge: [{ scope: 'cruise', action: 'dodge' }],
};

/** The stick that a set of codes covers, when they are all tilts of the same one. */
function stickOf(codes: readonly (string | undefined)[]): string | null {
  const sticks = new Set(codes.map((c) => /^Axis([0-3])[+-]$/.exec(c ?? '')?.[1]));
  const sides = new Set([...sticks].map((n) => (n === undefined ? -1 : Number(n) >> 1)));
  const [side = -1] = sides;
  return sides.size === 1 ? (STICKS[side] ?? null) : null;
}

/** Names for a pair or a cross of directions: "A D", "WASD", or the stick that has them all. */
function directions(sets: readonly (readonly string[])[], names: PadNames): string[] {
  const rows = Math.min(...sets.map((s) => s.length));
  return Array.from({ length: rows }, (_, i) => {
    const codes = sets.map((s) => s[i]!);
    const stick = stickOf(codes);
    if (stick) return stick;
    const caps = codes.map((c) => codeName(c, names));
    const isWord = caps.length > 2 && caps.every((c) => /^[A-Z]$/.test(c));
    return caps.join(isWord ? '' : ' ');
  });
}

/** Key or gesture names for a control. An empty list means the device has no such control. */
export function controlNames(
  control: Control,
  device: Device,
  bindings: Bindings,
  options: Pick<ControlOptions, 'mouseSteer'>,
  names: PadNames,
  /** The mode being played, for a control that both modes have. */
  scope: 'transit' | 'cruise' = 'transit',
): readonly string[] {
  if (device === 'touch') return TOUCH[control];
  const binds: Binds = bindings[device];
  const { transit, cruise } = binds;
  switch (control) {
    case 'anchor':
      return capsOf(transit.anchor, names).map((c) => c.name);
    case 'dodge':
      return capsOf(cruise.dodge, names).map((c) => c.name);
    case 'boost':
      return capsOf(binds[scope].boost, names).map((c) => c.name);
    case 'steer':
      return directions([transit.left, transit.right], names);
    case 'flightSteer': {
      const keys = directions([cruise.up, cruise.left, cruise.down, cruise.right], names);
      return device === 'desk' && options.mouseSteer ? ['Mouse', ...keys] : keys;
    }
    case 'reel': {
      const [into, out] = [transit.reelIn, transit.reelOut];
      const stick = stickOf([into[0], out[0]]);
      if (stick) return [stick];
      const hasWheel = into.includes('WheelUp') && out.includes('WheelDown');
      const name = (codes: readonly string[]) => {
        const code = (hasWheel && codes.find((c) => !c.startsWith('Wheel'))) || codes[0]!;
        return codeName(code, names);
      };
      if (hasWheel && into[0] === 'WheelUp' && out[0] === 'WheelDown') return ['Wheel'];
      return [`${name(into)} in`, `${name(out)} out`, ...(hasWheel ? ['Wheel'] : [])];
    }
  }
}
