/**
 * Which keys, buttons and sticks do what, and the rules for changing them. Plain data and no DOM: the
 * input in `src/app/input` reads it, the controls screen changes it, and every hint takes its names from it.
 *
 * A code is one thing a player can press or push:
 * - `KeyW`, `Space`: a key, by its place on the keyboard
 * - `Mouse0` (left), `Mouse2` (right), `WheelUp`, `WheelDown`
 * - `Pad0`: a controller button, by its number in the browser's standard layout
 * - `Axis0-`, `Axis0+`: a stick pushed one way (axes 0 and 1 are the left stick, 2 and 3 the right)
 */
const TUNING = {
  /** Most codes one action can have. */
  maxPerAction: 4,
  /** Dead zone that suits most sticks, as a share of the way. */
  stickDeadZone: 0.18,
};
export const MAX_CODES = TUNING.maxPerAction;

/** The keyboard and mouse are one set, because most players use both at once. */
export type BoundDevice = 'desk' | 'pad';

export interface Binds {
  transit: Record<'anchor' | 'left' | 'right' | 'reelIn' | 'reelOut' | 'boost', string[]>;
  cruise: Record<'left' | 'right' | 'up' | 'down' | 'dodge' | 'boost' | 'targetCam', string[]>;
  /** Works in every mode, so its codes are taken in all of them. */
  common: Record<'skip', string[]>;
}
export type Bindings = Record<BoundDevice, Binds>;
export type Scope = keyof Binds;
/** One action in one mode. */
export type Place = { [S in Scope]: { scope: S; action: keyof Binds[S] & string } }[Scope];

/** One layout for both modes: the main action (anchor, dodge) and boost keep their places. */
export const DEFAULT_BINDINGS: Bindings = {
  desk: {
    transit: {
      anchor: ['Space', 'Mouse0'],
      left: ['KeyA', 'ArrowLeft'],
      right: ['KeyD', 'ArrowRight'],
      reelIn: ['KeyW', 'ArrowUp', 'WheelUp'],
      reelOut: ['KeyS', 'ArrowDown', 'WheelDown'],
      boost: ['ShiftLeft', 'ShiftRight', 'Mouse2'],
    },
    cruise: {
      left: ['KeyA', 'ArrowLeft'],
      right: ['KeyD', 'ArrowRight'],
      up: ['KeyW', 'ArrowUp'],
      down: ['KeyS', 'ArrowDown'],
      dodge: ['Space', 'Mouse0'],
      boost: ['ShiftLeft', 'ShiftRight', 'Mouse2'],
      targetCam: ['KeyC'],
    },
    common: { skip: ['KeyT'] },
  },
  pad: {
    transit: {
      anchor: ['Pad0'],
      left: ['Axis0-'],
      right: ['Axis0+'],
      reelIn: ['Axis3-'],
      reelOut: ['Axis3+'],
      boost: ['Pad1', 'Pad2', 'Pad7'],
    },
    cruise: {
      left: ['Axis0-'],
      right: ['Axis0+'],
      up: ['Axis1-'],
      down: ['Axis1+'],
      dodge: ['Pad0', 'Pad5'],
      boost: ['Pad1', 'Pad2', 'Pad7'],
      targetCam: ['Pad3'],
    },
    common: { skip: ['Pad8'] },
  },
};

export type PadNames = 'xbox' | 'playstation';

export interface ControlOptions {
  /** Up and down swapped in the 3D flight. */
  invertY: boolean;
  /** The ship flies toward the mouse pointer. Off for players with a trackpad. */
  mouseSteer: boolean;
  /** Share of a stick's way that does nothing, 0 to 0.5. */
  stickDeadZone: number;
  /** 1 reaches full deflection at the edge of the stick, 2 halfway there. */
  stickSensitivity: number;
  /** Whose names the hints use for controller buttons. `auto` goes by the controller. */
  padNames: 'auto' | PadNames;
}

export const DEFAULT_OPTIONS: Readonly<ControlOptions> = {
  invertY: false,
  mouseSteer: true,
  stickDeadZone: TUNING.stickDeadZone,
  stickSensitivity: 1,
  padNames: 'auto',
};
export const OPTION_LIMITS = { stickDeadZone: [0, 0.5], stickSensitivity: [0.5, 2] } as const;

export const SCOPES: readonly Scope[] = ['transit', 'cruise', 'common'];
export const placesOf = (binds: Binds): Place[] =>
  SCOPES.flatMap((scope) =>
    Object.keys(binds[scope]).map((action) => ({ scope, action }) as Place),
  );
export const codesAt = (binds: Binds, { scope, action }: Place): readonly string[] =>
  (binds[scope] as Record<string, string[]>)[action] ?? [];

const isSamePlace = (a: Place, b: Place) => a.scope === b.scope && a.action === b.action;
/** Two actions that can be asked for at the same time cannot share a code. */
const overlaps = (a: Scope, b: Scope) => a === b || a === 'common' || b === 'common';

/**
 * Escape, P and the controller's Menu button always pause, so that nobody can lock themselves out.
 * Ctrl, Option, Command and the like are left out because with a letter they close the tab or switch
 * desktops, and a page can stop neither.
 */
/** `Unidentified` stands for every key the browser has no name for. */
const RESERVED =
  /^(Unidentified|Escape|KeyP|Tab|CapsLock|F\d+|(Control|Alt|Meta|OS|Fn|ContextMenu)\w*|Pad(9|16))$/;
const DESK_CODE = /^[A-Z]\w{0,31}$/;
const PAD_CODE = /^(Pad\d{1,2}|Axis\d{1,2}[+-])$/;

export const canBind = (device: BoundDevice, code: string): boolean =>
  !RESERVED.test(code) &&
  PAD_CODE.test(code) === (device === 'pad') &&
  (device === 'pad' || DESK_CODE.test(code));

function withCodes(binds: Binds, at: Place, codes: readonly string[]): Binds {
  return { ...binds, [at.scope]: { ...binds[at.scope], [at.action]: [...codes] } };
}

export type Assigned =
  | { ok: true; binds: Binds /** Actions that had the code before. */; from: Place[] }
  /** The code is the only one of another action, and there is nothing to give back for it. */
  | { ok: false; holder: Place };

/**
 * Gives `code` to an action in place of `old`, or beside its other codes when `old` is empty. Whoever had
 * the code gets the old one, so no code ever does two things and no action is left without one.
 */
export function assign(binds: Binds, at: Place, old: readonly string[], code: string): Assigned {
  const own = codesAt(binds, at);
  if (old.includes(code)) return { ok: true, binds, from: [] };
  const slot = own.findIndex((c) => old.includes(c));
  const kept = own.filter((c) => !old.includes(c) && c !== code);
  kept.splice(slot < 0 ? kept.length : Math.min(slot, kept.length), 0, code);
  let next = withCodes(binds, at, kept);
  const from = placesOf(binds).filter(
    (p) => !isSamePlace(p, at) && overlaps(p.scope, at.scope) && codesAt(binds, p).includes(code),
  );
  for (const holder of from) {
    // The old codes may still be in use where the holder also listens.
    const spare = old.filter((c) => !holders(next, holder.scope, c).length);
    const swapped = codesAt(next, holder).flatMap((c) => (c === code ? spare : [c]));
    if (swapped.length === 0) return { ok: false, holder };
    next = withCodes(next, holder, swapped.slice(0, MAX_CODES));
  }
  return { ok: true, binds: next, from };
}

/** The actions within reach of `scope` that a code belongs to. */
function holders(binds: Binds, scope: Scope, code: string): Place[] {
  return placesOf(binds).filter(
    (p) => overlaps(p.scope, scope) && codesAt(binds, p).includes(code),
  );
}

/** Takes codes away from an action. The last one stays. */
export function unassign(binds: Binds, at: Place, codes: readonly string[]): Binds {
  const left = codesAt(binds, at).filter((c) => !codes.includes(c));
  return left.length > 0 ? withCodes(binds, at, left) : binds;
}

const recordOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** What was saved, repaired: a mode with a gap or a code used twice goes back to its defaults. */
export function parseBindings(data: unknown): Bindings {
  const parse = (device: BoundDevice): Binds => {
    const saved = recordOf(recordOf(data)[device]);
    const binds = structuredClone(DEFAULT_BINDINGS[device]);
    for (const scope of SCOPES) Object.assign(binds[scope], usable(device, scope, saved[scope]));
    const isTwice = placesOf(binds).some((p) =>
      codesAt(binds, p).some((code) => holders(binds, p.scope, code).length > 1),
    );
    return isTwice ? structuredClone(DEFAULT_BINDINGS[device]) : binds;
  };
  return { desk: parse('desk'), pad: parse('pad') };
}

function usable(device: BoundDevice, scope: Scope, data: unknown): Record<string, string[]> {
  const saved = recordOf(data);
  const out: Record<string, string[]> = {};
  const used = new Set<string>();
  for (const [action, defaults] of Object.entries(DEFAULT_BINDINGS[device][scope])) {
    const codes = saved[action] ?? defaults;
    if (!Array.isArray(codes) || codes.length === 0 || codes.length > MAX_CODES) return {};
    for (const code of codes) {
      if (typeof code !== 'string' || !canBind(device, code) || used.has(code)) return {};
      used.add(code);
    }
    out[action] = [...codes];
  }
  return out;
}

export function parseOptions(data: unknown): ControlOptions {
  const saved = recordOf(data);
  const base = DEFAULT_OPTIONS;
  const flag = (id: 'invertY' | 'mouseSteer') => {
    const value = saved[id];
    return typeof value === 'boolean' ? value : base[id];
  };
  const amount = (id: keyof typeof OPTION_LIMITS) => {
    const value = saved[id];
    const [min, max] = OPTION_LIMITS[id];
    if (typeof value !== 'number' || !Number.isFinite(value)) return base[id];
    return Math.min(max, Math.max(min, value));
  };
  const names = saved.padNames;
  return {
    invertY: flag('invertY'),
    mouseSteer: flag('mouseSteer'),
    stickDeadZone: amount('stickDeadZone'),
    stickSensitivity: amount('stickSensitivity'),
    padNames: names === 'xbox' || names === 'playstation' ? names : 'auto',
  };
}
