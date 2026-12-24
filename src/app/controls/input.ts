import {
  type Commands,
  DEFAULT_KEYS,
  type KeyBindings,
  type PadBindings,
  type PadNames,
  padPreset,
} from './bindings';
import { PadReader, type StickFeel } from './pad';
import { Taps } from './taps';

/** A direction: x, y and z. */
type Dir = [number, number, number];

/** One short shake of the controller: how long, and its strong and weak motors from 0 to 1. */
export interface Shake {
  milliseconds: number;
  strong: number;
  weak: number;
}

/** What the player last used. The page shows its buttons and turns the way that suits it. */
export type Device = 'keys' | 'pad';

export interface PadStatus {
  /** `blocked`: the browser or the frame around the page refuses controllers. */
  state: 'seen' | 'none' | 'blocked';
  name: string;
  names: PadNames;
  /** Its buttons are where a standard controller has them. */
  standard: boolean;
}

export type Engine = 'rocket' | 'drive';
/** What the hands hold, before it means anything. `y` is +1 for W, the up arrow or the stick pushed away. */
export interface Held {
  x: number;
  y: number;
  roll: number;
  /** How hard, 0 to 1: a trigger gives its travel, a key or a button all of it. */
  thrust: number;
  boost: boolean;
  dodge: boolean;
  /** Held to swing on the sling. Pages have saved the button under this name. */
  drift: boolean;
  /** How hard the jets at the nose push back, 0 to 1. */
  reverse: number;
  /** Held to go back to the last ring. */
  back: boolean;
}

/** How the hands are read: which engine, and which way the player is looking. */
export interface Pointing {
  engine: Engine;
  invertPitch: boolean;
  /** The camera's right and up in the axes of the world. */
  cameraRight: Readonly<Dir>;
  cameraUp: Readonly<Dir>;
}

/** What a flight is told. `dirX`, `dirY`, `dirZ` is the held direction in the axes of the
 * world, as the player sees it. */
export interface Hands {
  pitch: number;
  yaw: number;
  roll: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  /** How hard, 0 to 1: a trigger gives its travel, a key or a button all of it. */
  thrust: number;
  boost: boolean;
  dodge: boolean;
  /** How hard the jets at the nose push back, 0 to 1. */
  reverse: number;
  /** Held to swing round an anchor. */
  sling: boolean;
  /** Held to go back to the last ring. The page drops it while it does not offer that. */
  back: boolean;
  engine: Engine;
}

export const noHands = (): Hands => ({
  pitch: 0,
  yaw: 0,
  roll: 0,
  dirX: 0,
  dirY: 0,
  dirZ: 0,
  thrust: 0,
  boost: false,
  dodge: false,
  reverse: 0,
  sling: false,
  back: false,
  engine: 'rocket',
});

export const nothingHeld = (): Held => ({
  x: 0,
  y: 0,
  roll: 0,
  thrust: 0,
  boost: false,
  dodge: false,
  drift: false,
  reverse: 0,
  back: false,
});

/** Whether the player does anything at all. */
export const isTouched = (held: Readonly<Held>): boolean =>
  Object.values(held).some((one) => one !== 0 && one !== false);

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
  out.dirZ = clampUnit(seenX * r[2] + seenY * u[2]);
  out.thrust = held.thrust;
  out.boost = held.boost;
  out.dodge = held.dodge;
  out.sling = held.drift;
  out.reverse = held.reverse;
  out.back = held.back;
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
  out.thrust = any(down, keys.thrust) ? 1 : 0;
  out.boost = any(down, keys.boost);
  out.dodge = any(down, keys.dodge);
  out.drift = any(down, keys.drift);
  out.reverse = any(down, keys.reverse) ? 1 : 0;
  out.back = any(down, keys.back);
  return out;
}

const isField = (target: EventTarget | null): boolean =>
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLInputElement && target.type !== 'range' && target.type !== 'checkbox');

/** The keyboard and one controller. `C` names the commands of the game that uses them. */
export class Controls<C extends string> {
  /** The keys as they are, and as the flight's steps see them. */
  private readonly down = new Set<string>();
  private readonly taps = new Taps();
  private readonly queue: C[] = [];
  private readonly reader: PadReader;
  private readonly seenCodes = new Set<string>();
  private padIndex = -1;
  private padNews: 'joined' | 'left' | null = null;
  private padWasPressed = false;
  private blocked = false;
  private left: ReadonlySet<string> = new Set();
  /** What the player last used. */
  device: Device = 'keys';
  /** Waits for the next key or button instead of flying with it. */
  private listener: { key?: (code: string) => void; button?: (button: number) => void } | null =
    null;

  /** How the controller's stick is read; the page's sliders change it. */
  feel: StickFeel = { deadzone: 0.15, sensitivity: 1 };
  keys: Readonly<KeyBindings> = DEFAULT_KEYS;
  buttons: Readonly<PadBindings> = padPreset('bumpers');

  /** Nothing is on the mouse or the trackpad: a palm on a MacBook's trackpad must not fly the ship. */
  constructor(private own: Readonly<Commands<C>>) {
    this.reader = new PadReader(own);
    window.addEventListener('keydown', (e) => {
      if (this.listener?.key) {
        e.preventDefault();
        const { key } = this.listener;
        this.listener = null;
        key(e.code);
        return;
      }
      if (this.left.has(e.code)) return;
      if (isField(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const command = this.own.keys[e.code];
      if (!command && !this.isBound(e.code)) return;
      e.preventDefault();
      // A command, such as sound off, is no way of flying: somebody with a controller goes on with it.
      if (this.isBound(e.code)) this.device = 'keys';
      if (command && !e.repeat) this.queue.push(command);
      this.down.add(e.code);
      this.taps.change(e.code, true);
    });
    window.addEventListener('keyup', (e) => {
      // A Mac never says that a letter was let go while Cmd was held, so every key is let go with it.
      if (e.key === 'Meta') this.letGo();
      this.down.delete(e.code);
      this.taps.change(e.code, false);
    });
    window.addEventListener('blur', () => this.release());
  }

  /** Other keys or buttons for the game's own commands, from now on. */
  setCommands(commands: Readonly<Commands<C>>): void {
    this.own = commands;
    this.reader.commands = commands;
  }

  private isBound(code: string): boolean {
    return Object.values(this.keys).some((codes) => codes.includes(code));
  }

  /** Keys that something else on the page listens to for now. */
  leave(keys: ReadonlySet<string>): void {
    this.left = keys;
  }

  /** Hands the next key or controller button to the page, once. Null stops waiting. */
  listen(
    listener: { key?: (code: string) => void; button?: (button: number) => void } | null,
  ): void {
    this.listener = listener;
  }

  /** The keys and controller buttons that the page sees as held right now, by their codes. */
  seen(): ReadonlySet<string> {
    this.seenCodes.clear();
    for (const code of this.down) this.seenCodes.add(code);
    for (const code of this.reader.codes) this.seenCodes.add(code);
    return this.seenCodes;
  }

  /** The stick as it stands, right and down positive. */
  stick(): readonly [x: number, y: number] {
    return [this.reader.x, this.reader.y];
  }

  /** The right stick, for looking around the ship. */
  look(): readonly [x: number, y: number] {
    return [this.reader.lookX, this.reader.lookY];
  }

  padStatus(): PadStatus {
    const { name, names, standard } = this.reader;
    return { state: name ? 'seen' : this.blocked ? 'blocked' : 'none', name, names, standard };
  }

  /** Lets go of the keys, as when the window loses the keyboard, and of the button that gave a command. */
  release(): void {
    this.letGo();
    this.reader.spendCommands();
  }

  private letGo(): void {
    this.down.clear();
    this.taps.clear();
  }

  /** Before each step of the flight, so that no tap falls between two of them. */
  step(): void {
    this.taps.step();
  }

  /** In a frame without a step. */
  settle(): void {
    this.taps.settle();
  }

  read(out: Held): Held {
    heldFromKeys(this.taps.keys, this.keys, out);
    const had = this.reader.name !== '';
    const pads = this.pads();
    const fresh = this.reader.read(pads, this.feel, this.buttons, out);
    const has = this.reader.name !== '';
    if (has !== had) this.padNews = has ? 'joined' : 'left';
    if (this.reader.active) this.device = 'pad';
    else if (!has) this.device = 'keys';
    this.padIndex = this.reader.index;
    for (const button of fresh) this.press(button);
    return out;
  }

  private press(button: number): void {
    if (this.listener?.button) {
      const { button: tell } = this.listener;
      this.listener = null;
      this.reader.spend(button);
      tell(button);
      return;
    }
    this.padWasPressed = true;
    const command = this.own.pad[button] ?? this.own.shared[button];
    if (command) this.queue.push(command);
  }

  /** Once: a controller was first seen, which a browser allows only after a button is pressed, or was lost. */
  controllerNews(): 'joined' | 'left' | null {
    const news = this.padNews;
    this.padNews = null;
    return news;
  }

  /** True once after any button of the controller was pressed. */
  padPressed(): boolean {
    const was = this.padWasPressed;
    this.padWasPressed = false;
    return was;
  }

  /** Shakes the controller, where the browser can. */
  shake({ milliseconds, strong, weak }: Readonly<Shake>): void {
    const pad = this.pads().find((p) => p?.index === this.padIndex);
    try {
      pad?.vibrationActuator
        ?.playEffect('dual-rumble', {
          duration: milliseconds,
          strongMagnitude: strong,
          weakMagnitude: weak,
        })
        ?.catch(() => {});
    } catch {
      // A controller without motors.
    }
  }

  /** The commands pressed since the last call. */
  commands(): C[] {
    return this.queue.splice(0);
  }

  /** A page inside a frame may be refused the controllers; the keyboard still works then. */
  private pads(): ReadonlyArray<Gamepad | null> {
    try {
      const pads = navigator.getGamepads();
      this.blocked = false;
      return pads;
    } catch {
      this.blocked = true;
      return [];
    }
  }
}
