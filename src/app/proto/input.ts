import type { momentum } from '@/sim';

type Dir = momentum.Dir;

const TUNING = {
  /** Stick travel that counts as none. */
  deadZone: 0.15,
  /** How far a trigger must be pulled to count as held. */
  trigger: 0.3,
  /** Controller buttons in the standard layout: A, B, X, Y, left bumper, right trigger, back, start. */
  pad: { dodge: 0, boost: 1, roll: 2, camera: 3, rollBumper: 4, thrust: 7, engine: 8, again: 9 },
};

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

/** A stick axis with its dead zone taken out, rescaled so that it still reaches 1. */
export function stick(value: number): number {
  const size = Math.abs(value);
  if (size <= TUNING.deadZone) return 0;
  return (Math.sign(value) * (size - TUNING.deadZone)) / (1 - TUNING.deadZone);
}

/** A controller's share, added to what the keyboard holds. Left stick, X or the left bumper to roll with it. */
export function addPad(pad: Pick<Gamepad, 'axes' | 'buttons'>, out: Held): Held {
  const pressed = (i: number): boolean => pad.buttons[i]?.pressed === true;
  const x = stick(pad.axes[0] ?? 0);
  const y = -stick(pad.axes[1] ?? 0);
  if (pressed(TUNING.pad.roll) || pressed(TUNING.pad.rollBumper))
    out.roll = clampUnit(out.roll + x);
  else out.x = clampUnit(out.x + x);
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
  private click = false;
  private padSeen = false;
  private padNews = false;
  private readonly padWas: Record<'camera' | 'engine' | 'again', boolean> = {
    camera: false,
    engine: false,
    again: false,
  };

  /** `surface` is what a mouse click dodges on. */
  constructor(surface: HTMLElement) {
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
    surface.addEventListener('pointerdown', () => {
      this.click = true;
    });
    window.addEventListener('pointerup', () => {
      this.click = false;
    });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Lets go of everything, as when the window loses the keyboard. */
  release(): void {
    this.down.clear();
    this.click = false;
  }

  read(out: Held): Held {
    heldFromKeys(this.down, out);
    out.dodge ||= this.click;
    const pad = this.pad();
    if (pad) {
      if (!this.padSeen) this.padNews = true;
      this.padSeen = true;
      addPad(pad, out);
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
