import { describe, expect, it } from 'vitest';
import {
  bindKey,
  bindPad,
  type Commands,
  canBind,
  capsOf,
  DEFAULT_KEYS,
  keyName,
  PAD_PRESETS,
  padName,
  padPreset,
  presetOf,
} from './bindings';

const commands: Commands = {
  keys: { KeyR: 'again', Enter: 'again' },
  pad: { 3: 'camera', 9: 'again' },
  shared: { 0: 'go' },
};

describe('changing keys', () => {
  it('replaces one key and leaves the other of the same action', () => {
    const keys = bindKey(DEFAULT_KEYS, 'dodge', 0, 'KeyK', commands);
    expect(keys.dodge).toEqual(['KeyK', 'KeyJ']);
    expect(DEFAULT_KEYS.dodge).toEqual(['KeyF', 'KeyJ']);
  });

  it('swaps with the action that had the key, so that none is left without one', () => {
    const keys = bindKey(DEFAULT_KEYS, 'thrust', 0, 'KeyW', commands);
    expect(keys.thrust).toEqual(['KeyW']);
    expect(keys.up).toEqual(['Space', 'ArrowUp']);
    const all = Object.values(keys).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it('refuses the keys of the page and those that the browser keeps', () => {
    for (const code of ['KeyR', 'Enter', 'ControlLeft', 'MetaRight', 'AltLeft', 'Escape', 'F5']) {
      expect(canBind(code, commands), code).toBe(false);
      expect(bindKey(DEFAULT_KEYS, 'thrust', 0, code, commands)).toEqual(DEFAULT_KEYS);
    }
    expect(canBind('KeyF', commands)).toBe(true);
  });
});

describe('changing controller buttons', () => {
  const pad = padPreset('bumpers');

  it('swaps, and leaves the buttons of the page alone', () => {
    expect(bindPad(pad, 'boost', 0, 1, commands)).toMatchObject({ boost: [1], thrust: [7, 6] });
    for (const button of Object.keys(commands.pad)) {
      expect(bindPad(pad, 'boost', 0, Number(button), commands)).toEqual(pad);
    }
  });

  it('gives every button of a preset one meaning, and knows a preset again', () => {
    for (const name of ['bumpers', 'free'] as const) {
      const all = Object.values(PAD_PRESETS[name]).flat();
      expect(new Set(all).size).toBe(all.length);
      expect(presetOf(padPreset(name))).toBe(name);
    }
    expect(presetOf(bindPad(pad, 'boost', 0, 10, commands))).toBe(null);
  });
});

describe('caps', () => {
  it('shows one cap for both Shifts and none for an arrow beside a letter', () => {
    expect(capsOf(DEFAULT_KEYS.boost)).toEqual([
      { name: 'Shift', codes: ['ShiftLeft', 'ShiftRight'] },
    ]);
    expect(capsOf(DEFAULT_KEYS.up)).toEqual([{ name: 'W', codes: ['KeyW', 'ArrowUp'] }]);
    expect(capsOf(DEFAULT_KEYS.dodge).map((c) => c.name)).toEqual(['F', 'J']);
    expect(['Digit1', 'Semicolon', 'Space'].map(keyName)).toEqual(['1', ';', 'Space']);
  });

  it('names the buttons as they are printed on each controller', () => {
    const all = (names: 'xbox' | 'playstation') =>
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((b) => padName(b, names)).join(' ');
    expect(all('xbox')).toBe('A B X Y LB RB LT RT View Menu');
    expect(all('playstation')).toBe('Cross Circle Square Triangle L1 R1 L2 R2 Create Options');
  });
});
