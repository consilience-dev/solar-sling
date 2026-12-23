import { describe, expect, it } from 'vitest';
import {
  bindKey,
  bindPad,
  canBind,
  capsOf,
  DEFAULT_KEYS,
  DEFAULT_PAD,
  keyName,
  PAD_COMMANDS,
} from './bindings';

describe('changing keys', () => {
  it('replaces one key and leaves the other of the same action', () => {
    const keys = bindKey(DEFAULT_KEYS, 'dodge', 0, 'KeyK');
    expect(keys.dodge).toEqual(['KeyK', 'KeyJ']);
    expect(DEFAULT_KEYS.dodge).toEqual(['KeyF', 'KeyJ']);
  });

  it('swaps with the action that had the key, so that none is left without one', () => {
    const keys = bindKey(DEFAULT_KEYS, 'thrust', 0, 'KeyW');
    expect(keys.thrust).toEqual(['KeyW']);
    expect(keys.up).toEqual(['Space', 'ArrowUp']);
    const all = Object.values(keys).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it('refuses the keys of the page and those that the browser keeps', () => {
    for (const code of ['KeyR', 'Enter', 'ControlLeft', 'MetaRight', 'AltLeft', 'Escape', 'F5']) {
      expect(canBind(code), code).toBe(false);
      expect(bindKey(DEFAULT_KEYS, 'thrust', 0, code)).toEqual(DEFAULT_KEYS);
    }
    expect(canBind('KeyF')).toBe(true);
  });
});

describe('changing controller buttons', () => {
  it('swaps, and leaves the buttons of the page alone', () => {
    expect(bindPad(DEFAULT_PAD, 'boost', DEFAULT_PAD.dodge)).toMatchObject({
      boost: DEFAULT_PAD.dodge,
      dodge: DEFAULT_PAD.boost,
    });
    for (const button of Object.keys(PAD_COMMANDS)) {
      expect(bindPad(DEFAULT_PAD, 'boost', Number(button))).toEqual(DEFAULT_PAD);
    }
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
});
