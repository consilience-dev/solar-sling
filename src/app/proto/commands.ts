import { type Commands, canBindPad, type PadBindings } from '../controls/bindings';
import type { Shake } from '../controls/input';

/** What this page does besides flying. `go` starts a flight from a card and means nothing during
 * one, `back` goes back among the buttons of the result, and `show` shows the move of a lesson, as `back` does there. */
export type Command =
  'go' | 'back' | 'camera' | 'engine' | 'again' | 'next' | 'frames' | 'tune' | 'mute' | 'show';

/** The two that lead to another course, on the D-pad. In the middle of a flight they have to be held. */
export const COURSE_BUTTONS = { back: 14, next: 15 };

/** They stay where they are, so that there is always a way back. */
export const COMMANDS: Readonly<Commands<Command>> = {
  keys: {
    KeyC: 'camera',
    KeyG: 'engine',
    KeyR: 'again',
    Enter: 'again',
    KeyN: 'next',
    KeyP: 'frames',
    KeyT: 'tune',
    KeyM: 'mute',
    KeyO: 'show',
  },
  pad: { 3: 'camera', [COURSE_BUTTONS.back]: 'back', [COURSE_BUTTONS.next]: 'next', 9: 'tune' },
  shared: { 0: 'go' },
};

/** View on Xbox, Create on PlayStation: a new flight at once, without a menu. */
export const AGAIN_BUTTON = 8;

/** The page's commands with the player's own button to fly again. */
export const commandsFor = (againButton: number): Commands<Command> => ({
  ...COMMANDS,
  pad: { ...COMMANDS.pad, [againButton]: 'again' },
});

/** Whether a button is free to mean "fly again": it is none of the page's others, nor one that flies the ship. */
export const canBeAgain = (button: number, bound: Readonly<PadBindings>): boolean =>
  canBindPad(button, COMMANDS) && !Object.values(bound).some((buttons) => buttons.includes(button));

/** What shakes the controller, by the kind of event in the flight. */
export const SHAKES: Readonly<Record<string, Shake>> = {
  hit: { milliseconds: 200, strong: 1, weak: 0.6 },
  boost: { milliseconds: 130, strong: 0, weak: 0.5 },
  break: { milliseconds: 110, strong: 0.5, weak: 0.4 },
  gate: { milliseconds: 90, strong: 0, weak: 0.35 },
};
