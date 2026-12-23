import type { KeyNames } from './lessons';
import { IDLE, Pads } from './pad';

export interface Controls {
  hold: boolean;
  boost: boolean;
  /** -1 left, 1 right. */
  steer: number;
}

const KEYS: Record<string, 'hold' | 'boost' | 'left' | 'right'> = {
  Space: 'hold',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};

const KEY_NAMES: KeyNames = {
  hold: 'Space',
  boost: 'Shift',
  steer: 'A and D',
  skip: 'T',
  next: 'any key',
  choose: 'F',
};
const PAD_NAMES: KeyNames = {
  hold: 'A',
  boost: 'B',
  steer: 'the left stick',
  skip: 'Y',
  next: 'A',
  choose: 'X',
};

const COMMANDS: Record<string, Command> = { KeyF: 'choose', KeyP: 'pause' };

/** Single presses that are not for the ship. */
export type Command = 'skip' | 'choose' | 'pause' | 'fill';

/** Keyboard, controller, or a press anywhere on the picture to hold. */
export class Input {
  private readonly down = new Set<string>();
  private pointer = false;
  private script: Partial<Controls> | null = null;
  /** A press that only closed a lesson or a card must not grab as well. */
  private swallowed = false;
  readonly pads = new Pads();
  /** Names of the device last used. */
  names: KeyNames = KEY_NAMES;
  /** The guide listens to its own skip key on the keyboard, so 'skip' comes from a controller only. */
  onCommand: (what: Command) => void = () => {};
  /** Runs on every new press. Returning true keeps it from the game. */
  onPress: (what: 'hold' | 'boost' | 'steer', isPad: boolean) => boolean = () => false;

  constructor(surface: HTMLElement) {
    addEventListener('keydown', (e) => {
      const key = KEYS[e.code];
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const command = COMMANDS[e.code];
      if (command && !e.repeat) this.onCommand(command);
      if (command || key) this.names = KEY_NAMES;
      if (!key || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement)
        return;
      e.preventDefault();
      if (e.repeat || this.down.has(e.code)) return;
      this.down.add(e.code);
      const press = key === 'left' || key === 'right' ? 'steer' : key;
      if (this.onPress(press, false) && key === 'hold') this.swallowed = true;
    });
    addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.settle();
    });
    addEventListener('blur', () => this.reset());
    surface.addEventListener('pointerdown', (e) => {
      this.pointer = true;
      this.names = KEY_NAMES;
      surface.setPointerCapture(e.pointerId);
      if (this.onPress('hold', false)) this.swallowed = true;
    });
    const up = () => {
      this.pointer = false;
      this.settle();
    };
    surface.addEventListener('pointerup', up);
    surface.addEventListener('pointercancel', up);
  }

  private has(what: string): boolean {
    for (const code of this.down) if (KEYS[code] === what) return true;
    return false;
  }
  private get holding(): boolean {
    const { a, rt } = this.pads.state;
    return a || rt || this.pointer || this.has('hold');
  }
  private settle(): void {
    if (!this.holding) this.swallowed = false;
  }
  /** Reads the controllers. Call once per frame. Plugged in at any time, one works from its first press. */
  poll(): void {
    const before = this.pads.state;
    this.pads.poll();
    const now = this.pads.state;
    if (now === IDLE) {
      this.settle();
      return;
    }
    if (Object.values(now).some(Boolean)) this.names = PAD_NAMES;
    const wasHeld = before.a || before.rt;
    if ((now.a || now.rt) && !wasHeld && this.onPress('hold', true)) this.swallowed = true;
    if (now.b && !before.b) this.onPress('boost', true);
    if (now.y && !before.y) this.onCommand('skip');
    if (now.x && !before.x) this.onCommand('choose');
    if (now.menu && !before.menu) this.onCommand('pause');
    if (now.view && !before.view) this.onCommand('fill');
    this.settle();
  }

  /** Felt only by a player who has the controller in hand. */
  rumble(heavy: number, light: number, ms: number): void {
    if (this.names === PAD_NAMES) this.pads.rumble(heavy, light, ms);
  }

  reset(): void {
    this.down.clear();
    this.pointer = false;
    this.swallowed = false;
  }

  /** For tests: replaces the player's hands until called with null. Reports presses like real ones. */
  drive(controls: Partial<Controls> | null): void {
    const before = this.script;
    this.script = controls && { ...before, ...controls };
    if (!controls) return;
    if (controls.hold && !before?.hold) this.onPress('hold', false);
    if (controls.boost && !before?.boost) this.onPress('boost', false);
  }

  read(): Controls {
    const live: Controls = {
      hold: this.holding && !this.swallowed,
      boost: this.pads.state.b || this.has('boost'),
      steer: this.pads.state.steer || Number(this.has('right')) - Number(this.has('left')),
    };
    return this.script ? { ...live, ...this.script } : live;
  }
}
