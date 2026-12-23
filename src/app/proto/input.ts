import type { momentum } from '@/sim';

type Dir = momentum.Dir;

const TUNING = {
  /** How far a trigger must be pulled to count as held. */
  trigger: 0.3,
  /**
   * Controller buttons in the standard layout, as Rocket League has them: A dodge (its jump), B boost, X held
   * to roll with the stick, Y camera, right trigger thrust. The bumpers roll left and right on their own,
   * the binding most players of that game choose.
   */
  pad: {
    dodge: 0,
    boost: 1,
    rollWithStick: 2,
    camera: 3,
    rollLeft: 4,
    rollRight: 5,
    thrust: 7,
    engine: 8,
    again: 9,
  },
};

/** How a stick is read. Players of Rocket League expect to set both. */
export interface StickFeel {
  /** Stick travel that counts as none, 0 to 1. */
  deadzone: number;
  /** Multiplies the stick, so that full turn comes before full travel. */
  sensitivity: number;
}

/**
 * Keys by their place on the keyboard, so that Shift and the layout do not change them. Ctrl is left out on
 * purpose: with W it closes the tab on Windows, with an arrow it switches desktops on a Mac, and a page can
 * stop neither.
 */
const KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  rollLeft: ['KeyQ'],
  rollRight: ['KeyE'],
  thrust: ['Space'],
  boost: ['ShiftLeft', 'ShiftRight'],
  dodge: ['KeyF', 'KeyJ'],
} as const;

/** The keys of the flight in the rows of a keyboard, for the panel that shows which ones the page sees. */
export const KEY_CAPS: ReadonlyArray<ReadonlyArray<readonly [code: string, cap: string]>> = [
  [
    ['KeyQ', 'Q'],
    ['KeyW', 'W'],
    ['KeyE', 'E'],
  ],
  [
    ['KeyA', 'A'],
    ['KeyS', 'S'],
    ['KeyD', 'D'],
    ['KeyF', 'F'],
    ['KeyJ', 'J'],
  ],
  [
    ['ShiftLeft', 'Shift'],
    ['Space', 'Space'],
    ['ShiftRight', 'Shift'],
  ],
];

export type Engine = 'rocket' | 'drive';
export type Command = 'camera' | 'engine' | 'again' | 'next' | 'frames' | 'tune' | 'mute';

const COMMANDS: Readonly<Record<string, Command>> = {
  KeyC: 'camera',
  KeyG: 'engine',
  KeyR: 'again',
  Enter: 'again',
  KeyN: 'next',
  KeyP: 'frames',
  KeyT: 'tune',
  KeyM: 'mute',
};

const HANDLED = new Set<string>([...Object.values(KEYS).flat(), ...Object.keys(COMMANDS)]);

/** What the hands hold, before it means anything. `y` is +1 for W, the up arrow or the stick pushed away. */
export interface Held {
  x: number;
  y: number;
  roll: number;
  thrust: boolean;
  boost: boolean;
  dodge: boolean;
}

/** How the hands are read: which engine, and which way the player is looking. */
export interface Pointing {
  engine: Engine;
  invertPitch: boolean;
  /** The camera's right and up in leg axes. */
  cameraRight: Readonly<Dir>;
  cameraUp: Readonly<Dir>;
}

/** What the flight model is told. `dirX`, `dirY` is the held direction across the leg, as the player sees it. */
export interface Hands {
  pitch: number;
  yaw: number;
  roll: number;
  dirX: number;
  dirY: number;
  thrust: boolean;
  boost: boolean;
  dodge: boolean;
  engine: Engine;
}

export const noHands = (): Hands => ({
  pitch: 0,
  yaw: 0,
  roll: 0,
  dirX: 0,
  dirY: 0,
  thrust: false,
  boost: false,
  dodge: false,
  engine: 'rocket',
});

export const nothingHeld = (): Held => ({
  x: 0,
  y: 0,
  roll: 0,
  thrust: false,
  boost: false,
  dodge: false,
});

const clampUnit = (v: number): number => Math.max(-1, Math.min(1, v));

/**
 * Turns what is held into what the model is told.
 *
 * Rocket League pointing: the keys turn the ship about its own axes, and pulling back lifts the nose, as on a
 * stick. The held direction, which the dodge follows, is the way the nose is being sent.
 * Gravity drive: the keys are the direction itself, as seen on screen.
 */
export function aim(held: Readonly<Held>, pointing: Readonly<Pointing>, out: Hands): Hands {
  let seenX = held.x;
  let seenY = held.y;
  if (pointing.engine === 'rocket') {
    out.pitch = pointing.invertPitch ? held.y : -held.y;
    out.yaw = held.x;
    out.roll = held.roll;
    seenX = out.yaw;
    seenY = out.pitch;
  } else {
    out.pitch = 0;
    out.yaw = 0;
    out.roll = 0;
  }
  const { cameraRight: r, cameraUp: u } = pointing;
  out.dirX = clampUnit(seenX * r[0] + seenY * u[0]);
  out.dirY = clampUnit(seenX * r[1] + seenY * u[1]);
  out.thrust = held.thrust;
  out.boost = held.boost;
  out.dodge = held.dodge;
  out.engine = pointing.engine;
  return out;
}

const any = (down: ReadonlySet<string>, codes: readonly string[]): boolean =>
  codes.some((c) => down.has(c));

/** The keyboard's share of what is held. */
export function heldFromKeys(down: ReadonlySet<string>, out: Held): Held {
  out.x = (any(down, KEYS.right) ? 1 : 0) - (any(down, KEYS.left) ? 1 : 0);
  out.y = (any(down, KEYS.up) ? 1 : 0) - (any(down, KEYS.down) ? 1 : 0);
  out.roll = (any(down, KEYS.rollRight) ? 1 : 0) - (any(down, KEYS.rollLeft) ? 1 : 0);
  out.thrust = any(down, KEYS.thrust);
  out.boost = any(down, KEYS.boost);
  out.dodge = any(down, KEYS.dodge);
  return out;
}

/** A stick axis with its dead zone taken out, rescaled so that it still reaches 1, then made keener. */
export function stick(value: number, feel: Readonly<StickFeel>): number {
  const size = Math.abs(value);
  if (size <= feel.deadzone) return 0;
  const travel = (size - feel.deadzone) / (1 - feel.deadzone);
  return Math.sign(value) * Math.min(1, travel * feel.sensitivity);
}

/** A controller's share, added to what the keyboard holds. */
export function addPad(
  pad: Pick<Gamepad, 'axes' | 'buttons'>,
  feel: Readonly<StickFeel>,
  out: Held,
): Held {
  const pressed = (i: number): boolean => pad.buttons[i]?.pressed === true;
  const x = stick(pad.axes[0] ?? 0, feel);
  const y = -stick(pad.axes[1] ?? 0, feel);
  const bumpers = (pressed(TUNING.pad.rollRight) ? 1 : 0) - (pressed(TUNING.pad.rollLeft) ? 1 : 0);
  if (pressed(TUNING.pad.rollWithStick)) out.roll = clampUnit(out.roll + x + bumpers);
  else {
    out.x = clampUnit(out.x + x);
    out.roll = clampUnit(out.roll + bumpers);
  }
  out.y = clampUnit(out.y + y);
  out.thrust ||= (pad.buttons[TUNING.pad.thrust]?.value ?? 0) > TUNING.trigger;
  out.boost ||= pressed(TUNING.pad.boost);
  out.dodge ||= pressed(TUNING.pad.dodge);
  return out;
}

const isField = (target: EventTarget | null): boolean =>
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLInputElement && target.type !== 'range' && target.type !== 'checkbox');

/** Keyboard, mouse and controller of the prototype page. */
export class Controls {
  private readonly down = new Set<string>();
  private readonly queue: Command[] = [];
  private padSeen = false;
  private padNews = false;
  private readonly padWas: Record<'camera' | 'engine' | 'again', boolean> = {
    camera: false,
    engine: false,
    again: false,
  };

  /** How the controller's stick is read; the page's sliders change it. */
  feel: StickFeel = { deadzone: 0.15, sensitivity: 1 };

  /** Nothing is on the mouse or the trackpad: a palm on a MacBook's trackpad must not fly the ship. */
  constructor() {
    window.addEventListener('keydown', (e) => {
      if (isField(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!HANDLED.has(e.code)) return;
      e.preventDefault();
      const command = COMMANDS[e.code];
      if (command && !e.repeat) this.queue.push(command);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
    });
    window.addEventListener('blur', () => this.release());
  }

  /** The keys the page sees as held right now. */
  seen(): ReadonlySet<string> {
    return this.down;
  }

  /** Lets go of everything, as when the window loses the keyboard. */
  release(): void {
    this.down.clear();
  }

  read(out: Held): Held {
    heldFromKeys(this.down, out);
    const pad = this.pad();
    if (pad) {
      if (!this.padSeen) this.padNews = true;
      this.padSeen = true;
      addPad(pad, this.feel, out);
      for (const name of ['camera', 'engine', 'again'] as const) {
        const now = pad.buttons[TUNING.pad[name]]?.pressed === true;
        if (now && !this.padWas[name]) this.queue.push(name);
        this.padWas[name] = now;
      }
    }
    return out;
  }

  /** True once, when a controller is first seen: the browser shows one only after a button is pressed. */
  controllerJoined(): boolean {
    const news = this.padNews;
    this.padNews = false;
    return news;
  }

  /** The commands pressed since the last call. */
  commands(): Command[] {
    return this.queue.splice(0);
  }

  /** A page inside a frame may be refused the controllers; the keyboard still works then. */
  private pad(): Gamepad | null {
    try {
      for (const pad of navigator.getGamepads?.() ?? []) {
        if (pad?.connected && pad.mapping === 'standard') return pad;
      }
    } catch {
      return null;
    }
    return null;
  }
}
