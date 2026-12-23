// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS } from '@/ui/bindings';
import { connectDevices, type Devices } from './devices';
import { InputState } from './state';

let surface: HTMLElement;
let state: InputState;
let devices: Devices;
let isFlying = true;

beforeEach(() => {
  isFlying = true;
  surface = document.createElement('div');
  document.body.append(surface);
  state = new InputState();
  devices = connectDevices(surface, state, () => isFlying);
});
afterEach(() => {
  devices.dispose();
  surface.remove();
});

const mouse = (type: string, buttons: number, target: HTMLElement = surface) =>
  target.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse', buttons, bubbles: true }));
const read = () => {
  const out = { anchor: false, steer: 0, boost: false, reel: 0 };
  state.readTransit(out);
  return out;
};

describe('mouse buttons', () => {
  it('boost while the other button holds the anchor, though the browser calls that a move', () => {
    mouse('pointerdown', 1);
    expect(read()).toMatchObject({ anchor: true, boost: false });
    mouse('pointermove', 3);
    expect(read()).toMatchObject({ anchor: true, boost: true });
    mouse('pointermove', 1);
    expect(read()).toMatchObject({ anchor: true, boost: false });
    mouse('pointerup', 0);
    expect(read().anchor).toBe(false);
  });

  it('do nothing for the ship when pressed in a menu or on a button', () => {
    isFlying = false;
    mouse('pointerdown', 1);
    isFlying = true;
    mouse('pointermove', 1);
    expect(read().anchor).toBe(false);
    mouse('pointerup', 0);
    mouse('pointerdown', 1, document.body);
    expect(read().anchor).toBe(false);
  });
});

it('listens to the keys that are bound now, and leaves the others to the page', () => {
  const bindings = structuredClone(DEFAULT_BINDINGS);
  bindings.desk.transit.anchor = ['KeyJ'];
  bindings.desk.cruise.dodge = ['KeyJ'];
  state.bindings = bindings;
  const press = (code: string) => {
    const e = new KeyboardEvent('keydown', { code, cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };
  expect(press('Space')).toBe(false);
  expect(read().anchor).toBe(false);
  expect(press('KeyJ')).toBe(true);
  expect(read().anchor).toBe(true);
});

it('never lets a bound side button leave the page, on the pause screen either', () => {
  const release = (button: number) => {
    const e = new MouseEvent('mouseup', { button, bubbles: true, cancelable: true });
    surface.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const bindings = structuredClone(DEFAULT_BINDINGS);
  bindings.desk.transit.anchor = ['Mouse3'];
  state.bindings = bindings;
  isFlying = false;
  expect(release(3)).toBe(true);
  // The player did not ask for this one, so the browser keeps it.
  expect(release(4)).toBe(false);
  bindings.desk.common.skip = ['Mouse4'];
  expect(release(4)).toBe(true);
});
