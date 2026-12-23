import type { Commands } from '../controls/bindings';
import type { Shake } from '../controls/input';

/** What this page does besides flying. `go` starts a flight from a card and means nothing during one. */
export type Command = 'go' | 'camera' | 'engine' | 'again' | 'next' | 'frames' | 'tune' | 'mute';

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
  },
  pad: { 3: 'camera', 8: 'next', 9: 'again' },
  shared: { 0: 'go' },
};

/** What shakes the controller, by the kind of event in the flight. */
export const SHAKES: Readonly<Record<string, Shake>> = {
  hit: { milliseconds: 200, strong: 1, weak: 0.6 },
  boost: { milliseconds: 130, strong: 0, weak: 0.5 },
  gate: { milliseconds: 90, strong: 0, weak: 0.35 },
};
