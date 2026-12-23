import { describe, expect, it } from 'vitest';
import {
  assign,
  canBind,
  codesAt,
  DEFAULT_BINDINGS,
  DEFAULT_OPTIONS,
  type Place,
  parseBindings,
  placesOf,
  unassign,
} from './model';
import { capsOf, codeName, controlNames, namesForPad } from './names';

const desk = DEFAULT_BINDINGS.desk;
const at = (scope: string, action: string) => ({ scope, action }) as Place;
const anchor = at('transit', 'anchor');
const boost = at('transit', 'boost');
const skip = at('common', 'skip');
const SHIFTS = ['ShiftLeft', 'ShiftRight'];

const assigned = (...args: Parameters<typeof assign>) => {
  const result = assign(...args);
  if (!result.ok) throw new Error(`refused for ${result.holder.action}`);
  return result;
};

describe('assigning', () => {
  it('puts a free key in the place of the old one', () => {
    const { binds, from } = assigned(desk, anchor, ['Space'], 'KeyJ');
    expect(binds.transit.anchor).toEqual(['KeyJ', 'Mouse0']);
    expect(binds.cruise).toEqual(desk.cruise);
    expect(from).toEqual([]);
    expect(desk.transit.anchor).toEqual(['Space', 'Mouse0']);
  });

  it('swaps with the action that had the key, in the same mode only', () => {
    const { binds, from } = assigned(desk, boost, SHIFTS, 'Space');
    expect(binds.transit.boost).toEqual(['Space', 'Mouse2']);
    expect(binds.transit.anchor).toEqual([...SHIFTS, 'Mouse0']);
    expect(binds.cruise.dodge).toEqual(['Space', 'Mouse0']);
    expect(from).toEqual([anchor]);
  });

  it('adds one more, and takes it from an action that has others', () => {
    const { binds } = assigned(desk, boost, [], 'KeyW');
    expect(binds.transit.boost).toEqual([...SHIFTS, 'Mouse2', 'KeyW']);
    expect(binds.transit.reelIn).toEqual(['ArrowUp', 'WheelUp']);
  });

  it('never leaves an action without a key', () => {
    expect(assign(desk, boost, [], 'KeyT')).toEqual({ ok: false, holder: skip });
    // Shift cannot go to the skip key either, because it boosts in the flight.
    expect(assign(desk, boost, SHIFTS, 'KeyT')).toEqual({ ok: false, holder: skip });
    expect(unassign(desk, skip, ['KeyT'])).toBe(desk);
    expect(unassign(desk, boost, SHIFTS).transit.boost).toEqual(['Mouse2']);
  });

  it('keeps every key to one meaning, whatever is pressed', () => {
    let binds = desk;
    const codes = placesOf(desk).flatMap((p) => codesAt(desk, p));
    placesOf(desk).forEach((place, i) => {
      for (const code of [codes[(i * 7) % codes.length]!, codes[(i * 11 + 3) % codes.length]!]) {
        const result = assign(binds, place, codesAt(binds, place).slice(0, 1), code);
        if (result.ok) binds = result.binds;
      }
    });
    expect(binds).not.toEqual(desk);
    expect(parseBindings({ desk: binds, pad: DEFAULT_BINDINGS.pad }).desk).toEqual(binds);
  });

  it('keeps pause, and keys the browser needs, out of it', () => {
    for (const code of [
      'Unidentified',
      'Escape',
      'KeyP',
      'Tab',
      'F5',
      'ControlLeft',
      'MetaRight',
      'Pad0',
    ])
      expect(canBind('desk', code), code).toBe(false);
    for (const code of ['KeyF', 'Mouse4', 'WheelUp', 'Numpad0', 'Backquote'])
      expect(canBind('desk', code), code).toBe(true);
    for (const code of ['Pad9', 'KeyF', 'Mouse0']) expect(canBind('pad', code), code).toBe(false);
    for (const code of ['Pad4', 'Axis2-']) expect(canBind('pad', code), code).toBe(true);
  });
});

describe('names', () => {
  it.each([
    ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'xbox'],
    ['Xbox Wireless Controller Extended Gamepad', 'xbox'],
    ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', 'playstation'],
    ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'playstation'],
    ['054c-0ce6-Wireless Controller', 'playstation'],
    ['Some other pad', 'xbox'],
  ])('%s has %s names', (id, names) => {
    expect(namesForPad(id)).toBe(names);
  });

  it('call each button what is printed on it', () => {
    expect(['Pad0', 'Pad5', 'Pad7', 'Axis0-'].map((c) => codeName(c, 'xbox'))).toEqual([
      ...['A', 'RB', 'RT', 'Left stick ←'],
    ]);
    expect(['Pad0', 'Pad5', 'Pad7', 'Pad8'].map((c) => codeName(c, 'playstation'))).toEqual([
      ...['Cross', 'R1', 'R2', 'Create'],
    ]);
    expect(['KeyF', 'Digit4', 'Numpad4', 'NumpadEnter'].map((c) => codeName(c, 'xbox'))).toEqual([
      ...['F', '4', 'Num 4', 'Num Enter'],
    ]);
    expect(capsOf(SHIFTS, 'xbox')).toEqual([{ name: 'Shift', codes: SHIFTS }]);
    expect(capsOf(['ShiftLeft'], 'xbox')[0]?.name).toBe('Left Shift');
  });

  it('follow the bindings in every hint', () => {
    const say = (control: Parameters<typeof controlNames>[0], device: 'desk' | 'pad' = 'desk') =>
      controlNames(control, device, bindings, options, 'xbox');
    let bindings = DEFAULT_BINDINGS;
    let options = DEFAULT_OPTIONS;
    expect(say('anchor')).toEqual(['Space', 'Left mouse']);
    expect(say('reel')).toEqual(['W in', 'S out', 'Wheel']);
    expect(say('steer')).toEqual(['A D', '← →']);
    expect(say('flightSteer')).toEqual(['Mouse', 'WASD', '↑ ← ↓ →']);
    expect(say('flightSteer', 'pad')).toEqual(['Left stick']);
    expect(say('reel', 'pad')).toEqual(['Right stick']);

    const changed = structuredClone(DEFAULT_BINDINGS);
    changed.desk.transit.anchor = ['KeyJ'];
    changed.pad.transit.left = ['Pad14'];
    changed.pad.transit.right = ['Pad15'];
    bindings = changed;
    options = { ...options, mouseSteer: false };
    expect(say('anchor')).toEqual(['J']);
    expect(say('flightSteer')[0]).toBe('WASD');
    expect(say('steer', 'pad')).toEqual(['D-pad ← D-pad →']);
  });
});
