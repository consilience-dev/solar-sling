import type { KeyNames } from './lessons';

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

/** Standard mapping. The trigger is analogue, so it counts from half way. */
const PAD = {
  a: 0,
  b: 1,
  y: 3,
  rightTrigger: 7,
  left: 14,
  right: 15,
  pressed: 0.5,
  deadZone: 0.2,
};
const KEY_NAMES: KeyNames = { hold: 'Space', boost: 'Shift', steer: 'A and D' };
const PAD_NAMES: KeyNames = { hold: 'A', boost: 'B', steer: 'the left stick' };

/** Keyboard, controller, or a press anywhere on the picture to hold. */
export class Input {
  private readonly down = new Set<string>();
  private pointer = false;
  private script: Partial<Controls> | null = null;
  /** A press that only closed a lesson or a card must not grab as well. */
  private swallowed = false;
  private pad = { hold: false, boost: false, steer: 0, skip: false };
  /** Names of the device last used. */
  names: KeyNames = KEY_NAMES;
  /** Y on a controller. The guide listens to its own key on the keyboard. */
  onSkip: () => void = () => {};
  /** F, or Y on a controller while no lesson is open. */
  onFlyingStart: () => void = () => {};
  /** Runs on every new press. Returning true keeps it from the game. */
  onPress: (what: 'hold' | 'boost' | 'steer', isPad: boolean) => boolean = () => false;

  constructor(surface: HTMLElement) {
    addEventListener('keydown', (e) => {
      const key = KEYS[e.code];
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyF' && !e.repeat) this.onFlyingStart();
      if (!key || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement)
        return;
      e.preventDefault();
      if (e.repeat || this.down.has(e.code)) return;
      this.down.add(e.code);
      this.names = KEY_NAMES;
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
    return this.pad.hold || this.pointer || this.has('hold');
  }
  private settle(): void {
    if (!this.holding) this.swallowed = false;
  }
  /** Reads the controller. Call once per frame. Plugged in at any time, it works from its first press. */
  poll(): void {
    const pads = navigator.getGamepads?.() ?? [];
    const now = { hold: false, boost: false, steer: 0, skip: false };
    for (const pad of pads) {
      if (!pad?.connected) continue;
      const on = (...ids: number[]) =>
        ids.some((i) => (pad.buttons[i]?.value ?? 0) > PAD.pressed || pad.buttons[i]?.pressed);
      now.hold ||= on(PAD.a, PAD.rightTrigger);
      now.boost ||= on(PAD.b);
      now.skip ||= on(PAD.y);
      const stick = pad.axes[0] ?? 0;
      const past = Math.max(0, Math.abs(stick) - PAD.deadZone) / (1 - PAD.deadZone);
      now.steer += Math.sign(stick) * past + Number(on(PAD.right)) - Number(on(PAD.left));
    }
    now.steer = Math.min(1, Math.max(-1, now.steer));
    const before = this.pad;
    this.pad = now;
    if (now.hold || now.boost || now.skip || now.steer !== 0) this.names = PAD_NAMES;
    if (now.hold && !before.hold && this.onPress('hold', true)) this.swallowed = true;
    if (now.boost && !before.boost) this.onPress('boost', true);
    if (now.skip && !before.skip) this.onSkip();
    if (!now.hold && before.hold) this.settle();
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
      boost: this.pad.boost || this.has('boost'),
      steer: this.pad.steer || Number(this.has('right')) - Number(this.has('left')),
    };
    return this.script ? { ...live, ...this.script } : live;
  }
}
