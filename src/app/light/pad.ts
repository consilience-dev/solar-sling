/** The controller on the two pages near light speed: it flies the ship, starts a flight and sets the choices. */

import { type Commands, DEFAULT_KEYS, type KeyBindings, padName } from '../controls/bindings';
import type { Hands, Held, PadStatus } from '../controls/input';

const TUNING = {
  /** A stick pushed so far moves one choice on, and moves again once it is back inside `rest`. */
  push: 0.6,
  rest: 0.3,
};

export type Shows = 'choices' | 'flying' | 'over';
export type Step = 'up' | 'down' | 'left' | 'right';
export type Command = 'go' | 'choices' | 'watch' | Step;

/** This ship has no boost, so Shift pushes back too. */
export const KEYS: Readonly<KeyBindings> = {
  ...DEFAULT_KEYS,
  reverse: ['KeyX', 'ShiftLeft', 'ShiftRight'],
  boost: [],
};

const keys = { Enter: 'go', KeyR: 'go', Escape: 'choices' } as const;
const START = { 9: 'go', 8: 'choices' } as const;
/**
 * A starts, as in any game, and so does the trigger that a pilot pulls to fly off. After a flight that trigger may
 * still be at work, and so may B, which is thrust as well: neither of them does anything there.
 */
const COMMANDS: Readonly<Record<Shows, Commands<Command>>> = {
  choices: {
    keys,
    pad: { ...START, 0: 'go', 3: 'watch', 12: 'up', 13: 'down', 14: 'left', 15: 'right' },
    shared: { 7: 'go' },
  },
  flying: { keys, pad: START, shared: {} },
  over: { keys, pad: { ...START, 0: 'go' }, shared: {} },
};
export const commandsIn = (shows: Shows): Commands<Command> => COMMANDS[shows];

type FlightInput = Record<'pitch' | 'yaw' | 'roll' | 'thrust' | 'reverse', number>;

/** What the hands tell the ship. */
export function steer(held: Readonly<Held>, hands: Readonly<Hands>, out: FlightInput): void {
  out.pitch = hands.pitch;
  out.yaw = hands.yaw;
  out.roll = hands.roll;
  out.thrust = held.thrust;
  out.reverse = held.reverse;
}

/** One line of choices on the card. */
export interface Row {
  count: number;
  at(): number;
  pick(option: number): void;
}

/** Walks through the choices on a card with the D-pad or the left stick. */
export class CardWalk {
  /** The line that the controller is on. */
  row = 0;
  private isPushed = false;

  constructor(private readonly rows: readonly Row[]) {}

  move(step: Step): void {
    if (step === 'up' || step === 'down') {
      const to = this.row + (step === 'down' ? 1 : -1);
      this.row = Math.max(0, Math.min(this.rows.length - 1, to));
      return;
    }
    const row = this.rows[this.row];
    if (!row) return;
    const to = row.at() + (step === 'right' ? 1 : -1);
    if (to >= 0 && to < row.count) row.pick(to);
  }

  /** The stick as it stands, right and down positive. Call it when no card is up too, so that a held stick waits. */
  stick(x: number, y: number, isUp: boolean): void {
    const far = Math.max(Math.abs(x), Math.abs(y));
    if (far < TUNING.rest) this.isPushed = false;
    if (far < TUNING.push || this.isPushed) return;
    this.isPushed = true;
    if (!isUp) return;
    if (Math.abs(x) > Math.abs(y)) this.move(x > 0 ? 'right' : 'left');
    else this.move(y > 0 ? 'down' : 'up');
  }
}

/** What the card says about the controller. */
export function padLine({ state, names, standard }: Readonly<PadStatus>): string {
  if (state === 'blocked')
    return 'Controller: this window blocks it. Open the page in a tab of its own.';
  if (state === 'none') return 'Controller: none seen yet. Press any button on it.';
  const go = padName(0, names);
  const ready = `Controller ready. ${go} or ${padName(7, names)} flies. The D-pad or left stick changes the choices.`;
  return standard ? ready : `${ready} This browser may have mixed up its buttons.`;
}
