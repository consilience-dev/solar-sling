/** Reads one controller out of those that the browser shows. Knows nothing of the page, so it runs in tests. */

import { type Commands, type PadBindings, type PadNames, padCode } from './bindings';
import type { Held } from './input';

const TUNING = {
  /** How far a trigger must be pulled to count as held. */
  trigger: 0.3,
  /** Travel of a trigger that counts as none where its travel matters: a worn one does not rest at 0. */
  slack: 0.05,
  /** Stick travel that says the player has taken up the controller: more than a worn stick drifts. */
  takeUp: 0.5,
};

/** How a stick is read. Players of Rocket League expect to set both. */
export interface StickFeel {
  /** Stick travel that counts as none, 0 to 1. */
  deadzone: number;
  /** Multiplies the stick, so that full turn comes before full travel. */
  sensitivity: number;
}

export type PadLike = Pick<Gamepad, 'axes' | 'buttons' | 'connected' | 'id' | 'index' | 'mapping'>;

const clampUnit = (v: number): number => Math.max(-1, Math.min(1, v));

/** A stick axis with its dead zone taken out, rescaled so that it still reaches 1, then made keener. */
export function stick(value: number, feel: Readonly<StickFeel>): number {
  const size = Math.abs(value);
  if (size <= feel.deadzone) return 0;
  const travel = (size - feel.deadzone) / (1 - feel.deadzone);
  return Math.sign(value) * Math.min(1, travel * feel.sensitivity);
}

/** A trigger counts from part of its travel on, wherever it is bound. */
const buttonsDown = (pad: Pick<Gamepad, 'buttons'>): Set<number> => {
  const down = new Set<number>();
  pad.buttons.forEach((b, i) => {
    if (b.pressed || b.value > TUNING.trigger) down.add(i);
  });
  return down;
};

/** A button is down, or the left stick is pushed. */
const isUsed = (pad: PadLike): boolean =>
  buttonsDown(pad).size > 0 || Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) > TUNING.takeUp;

/** How far a button is pulled, 0 to 1. One without travel is all or nothing. */
export function pullOf({ pressed, value }: Pick<GamepadButton, 'pressed' | 'value'>): number {
  if (value === 0) return pressed ? 1 : 0;
  return clampUnit(Math.max(0, value - TUNING.slack) / (1 - TUNING.slack));
}

/**
 * A controller's share, added to what the keyboard holds. `down` are the buttons that count as held,
 * and `pulls` says how far each one is pulled.
 */
export function addPad(
  axes: readonly number[],
  down: ReadonlySet<number>,
  pulls: ReadonlyMap<number, number>,
  feel: Readonly<StickFeel>,
  bound: Readonly<PadBindings>,
  out: Held,
): Held {
  const held = (buttons: readonly number[]): boolean => buttons.some((b) => down.has(b));
  const x = stick(axes[0] ?? 0, feel);
  const y = -stick(axes[1] ?? 0, feel);
  const alone = (held(bound.rollRight) ? 1 : 0) - (held(bound.rollLeft) ? 1 : 0);
  if (held(bound.rollStick)) out.roll = clampUnit(out.roll + x + alone);
  else {
    out.x = clampUnit(out.x + x);
    out.roll = clampUnit(out.roll + alone);
  }
  out.y = clampUnit(out.y + y);
  for (const b of bound.thrust) out.thrust = Math.max(out.thrust, pulls.get(b) ?? 0);
  for (const b of bound.reverse) out.reverse = Math.max(out.reverse, pulls.get(b) ?? 0);
  out.boost ||= held(bound.boost);
  out.dodge ||= held(bound.dodge);
  out.drift ||= held(bound.drift);
  out.back ||= held(bound.back);
  return out;
}

/** The name without the numbers that browsers wrap around it. */
export const padTitle = (id: string): string =>
  id
    .replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '')
    .replace(/\s*\([^)]*(standard|vendor|xinput)[^)]*\)\s*$/i, '')
    .trim() || 'Controller';

/** Which names are printed on it. 054c is Sony's number; anything unknown is most likely laid out as Xbox. */
export const namesFor = (id: string): PadNames =>
  /054c|playstation|dualshock|dualsense|\bps[345]\b/i.test(id) ? 'playstation' : 'xbox';

export class PadReader {
  /** The browser's number of the controller in use, or -1. */
  index = -1;
  private down = new Set<number>();
  /** Held buttons that have done their work, such as starting the flight, and count again once let go. */
  private readonly spent = new Set<number>();
  /** The held buttons by the codes of their caps. */
  readonly codes = new Set<string>();
  /** The stick as it stands, right and down positive. */
  x = 0;
  y = 0;
  /** The right stick with its dead zone taken out, which looks around the ship: right and back positive. */
  lookX = 0;
  lookY = 0;
  /** Empty while there is no controller. */
  name = '';
  names: PadNames = 'xbox';
  /** The buttons are where the browser's standard has them. */
  standard = true;
  /** The controller was used since the last read. */
  active = false;

  constructor(public commands: Readonly<Commands>) {}

  /** Adds the controller to `out` and returns the buttons that have just gone down. */
  read(
    pads: ReadonlyArray<PadLike | null>,
    feel: Readonly<StickFeel>,
    bound: Readonly<PadBindings>,
    out: Held,
  ): number[] {
    const pad = this.pick(pads);
    this.codes.clear();
    this.active = false;
    if (!pad) {
      this.index = -1;
      this.name = '';
      this.x = this.y = this.lookX = this.lookY = 0;
      this.down.clear();
      this.spent.clear();
      return [];
    }
    const now = buttonsDown(pad);
    if (pad.index !== this.index) {
      // The press that makes a browser show a controller only wakes it.
      this.index = pad.index;
      this.name = padTitle(pad.id);
      this.names = namesFor(pad.id);
      this.standard = pad.mapping === 'standard';
      this.spent.clear();
      for (const b of now) this.spent.add(b);
      this.down = now;
      this.active = true;
    }
    for (const b of this.spent) if (!now.has(b)) this.spent.delete(b);
    const fresh = [...now].filter((b) => !this.down.has(b));
    this.down = now;
    this.x = pad.axes[0] ?? 0;
    this.y = pad.axes[1] ?? 0;
    const look = { deadzone: feel.deadzone, sensitivity: 1 };
    this.lookX = stick(pad.axes[2] ?? 0, look);
    this.lookY = stick(pad.axes[3] ?? 0, look);
    this.active ||= fresh.length > 0 || Math.hypot(this.x, this.y) > TUNING.takeUp;
    const counted = new Set<number>();
    for (const b of now) {
      this.codes.add(padCode(b));
      if (!this.spent.has(b)) counted.add(b);
    }
    const pulls = new Map<number, number>();
    pad.buttons.forEach((button, b) => {
      if (!this.spent.has(b)) pulls.set(b, pullOf(button));
    });
    addPad(pad.axes, counted, pulls, feel, bound, out);
    return fresh;
  }

  /** A button that has just done something else must not fly the ship until it is pressed again. */
  spend(button: number): void {
    if (this.down.has(button)) this.spent.add(button);
  }

  /** Thrust may be held on into a flight; the button that started it may not dodge at once. */
  spendCommands(): void {
    const { pad, shared } = this.commands;
    for (const b of this.down) {
      if (b in shared || b in pad) this.spent.add(b);
    }
  }

  /** The controller in use, unless another one is being pressed while it rests. */
  private pick(pads: ReadonlyArray<PadLike | null>): PadLike | null {
    const there = pads.filter((p): p is PadLike => p?.connected === true);
    const mine = there.find((p) => p.index === this.index) ?? null;
    if (mine && isUsed(mine)) return mine;
    // One whose buttons lie elsewhere may be no controller at all, so it has to be pressed first.
    return (
      there.find((p) => buttonsDown(p).size > 0) ??
      // A ghost of the driver often comes first in the list, so a stick that moves counts as well.
      there.find((p) => p.mapping === 'standard' && isUsed(p)) ??
      mine ??
      there.find((p) => p.mapping === 'standard') ??
      null
    );
  }
}
