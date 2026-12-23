import type { momentum } from '@/sim';
import {
  COMMANDS,
  type Command,
  DEFAULT_KEYS,
  DEFAULT_PAD,
  type KeyBindings,
  PAD_COMMANDS,
  type PadBindings,
} from './bindings';

type Dir = momentum.Dir;

const TUNING = {
  /** How far a trigger must be pulled to count as held. */
  trigger: 0.3,
};

/** How a stick is read. Players of Rocket League expect to set both. */
export interface StickFeel {
  /** Stick travel that counts as none, 0 to 1. */
  deadzone: number;
  /** Multiplies the stick, so that full turn comes before full travel. */
  sensitivity: number;
}

export type Engine = 'rocket' | 'drive';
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
export function heldFromKeys(
  down: ReadonlySet<string>,
  keys: Readonly<KeyBindings>,
  out: Held,
): Held {
  out.x = (any(down, keys.right) ? 1 : 0) - (any(down, keys.left) ? 1 : 0);
  out.y = (any(down, keys.up) ? 1 : 0) - (any(down, keys.down) ? 1 : 0);
  out.roll = (any(down, keys.rollRight) ? 1 : 0) - (any(down, keys.rollLeft) ? 1 : 0);
  out.thrust = any(down, keys.thrust);
  out.boost = any(down, keys.boost);
  out.dodge = any(down, keys.dodge);
  return out;
}

/** A stick axis with its dead zone taken out, rescaled so that it still reaches 1, then made keener. */
export function stick(value: number, feel: Readonly<StickFeel>): number {
  const size = Math.abs(value);
  if (size <= feel.deadzone) return 0;
  const travel = (size - feel.deadzone) / (1 - feel.deadzone);
  return Math.sign(value) * Math.min(1, travel * feel.sensitivity);
}

const isDown = (button: GamepadButton | undefined): boolean =>
  button !== undefined && (button.pressed || button.value > TUNING.trigger);

/** A controller's share, added to what the keyboard holds. */
export function addPad(
  pad: Pick<Gamepad, 'axes' | 'buttons'>,
  feel: Readonly<StickFeel>,
  bound: Readonly<PadBindings>,
  out: Held,
): Held {
  // A trigger counts from part of its travel on, wherever it is bound.
  const pressed = (i: number): boolean => isDown(pad.buttons[i]);
  const x = stick(pad.axes[0] ?? 0, feel);
  const y = -stick(pad.axes[1] ?? 0, feel);
  const alone = (pressed(bound.rollRight) ? 1 : 0) - (pressed(bound.rollLeft) ? 1 : 0);
  if (pressed(bound.rollStick)) out.roll = clampUnit(out.roll + x + alone);
  else {
    out.x = clampUnit(out.x + x);
    out.roll = clampUnit(out.roll + alone);
  }
  out.y = clampUnit(out.y + y);
  out.thrust ||= pressed(bound.thrust);
  out.boost ||= pressed(bound.boost);
  out.dodge ||= pressed(bound.dodge);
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
  private padWas = new Set<number>();
  /** Waits for the next key or button instead of flying with it. */
  private listener: { key?: (code: string) => void; button?: (button: number) => void } | null =
    null;

  /** How the controller's stick is read; the page's sliders change it. */
  feel: StickFeel = { deadzone: 0.15, sensitivity: 1 };
  keys: Readonly<KeyBindings> = DEFAULT_KEYS;
  buttons: Readonly<PadBindings> = DEFAULT_PAD;

  /** Nothing is on the mouse or the trackpad: a palm on a MacBook's trackpad must not fly the ship. */
  constructor() {
    window.addEventListener('keydown', (e) => {
      if (this.listener?.key) {
        e.preventDefault();
        const { key } = this.listener;
        this.listener = null;
        key(e.code);
        return;
      }
      if (isField(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const command = COMMANDS[e.code];
      if (!command && !this.isBound(e.code)) return;
      e.preventDefault();
      if (command && !e.repeat) this.queue.push(command);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
    });
    window.addEventListener('blur', () => this.release());
  }

  private isBound(code: string): boolean {
    return Object.values(this.keys).some((codes) => codes.includes(code));
  }

  /** Hands the next key or controller button to the page, once. Null stops waiting. */
  listen(
    listener: { key?: (code: string) => void; button?: (button: number) => void } | null,
  ): void {
    this.listener = listener;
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
    heldFromKeys(this.down, this.keys, out);
    const pad = this.pad();
    if (pad) {
      if (!this.padSeen) this.padNews = true;
      this.padSeen = true;
      addPad(pad, this.feel, this.buttons, out);
      const now = new Set<number>();
      pad.buttons.forEach((button, i) => {
        if (isDown(button)) now.add(i);
      });
      for (const i of now) if (!this.padWas.has(i)) this.press(i);
      this.padWas = now;
    }
    return out;
  }

  private press(button: number): void {
    if (this.listener?.button) {
      const { button: tell } = this.listener;
      this.listener = null;
      tell(button);
      return;
    }
    const command = PAD_COMMANDS[button];
    if (command) this.queue.push(command);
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
