// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Mounted, mountForTest } from '../../test-utils';

let ui: Mounted;
/** What the browser reports for the one controller. */
let pad: { id: string; connected: true; axes: number[]; buttons: Array<{ pressed: boolean }> };
const plugIn = () => vi.stubGlobal('navigator', { ...navigator, getGamepads: () => [pad] });
const wait = (ms = 200) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  pad = {
    id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
  };
});
afterEach(() => {
  ui.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = async () => {
  ui = await mountForTest();
  await ui.click(ui.button('Settings'));
  await ui.click(ui.button('Change controls'));
};
const send = (event: Event) =>
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event));
const key = (code: string) =>
  send(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true }));
const mouse = async (button: number) => {
  await send(new MouseEvent('mousedown', { button, bubbles: true }));
  await send(new MouseEvent('mouseup', { button, bubbles: true }));
  await send(new MouseEvent('click', { button, bubbles: true }));
  await wait(1);
};
const press = async (button: number) => {
  pad.buttons[button]!.pressed = true;
  await wait();
  pad.buttons[button]!.pressed = false;
  await wait();
};
const said = () => ui.text('.controls-say');
const cap = (label: string) => ui.click(ui.button(`${label}. Change it`));
const tab = async (value: string) => {
  const input = ui.root.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;
  await ui.click(input);
};

describe('controls screen', () => {
  it('gives an action the next key pressed, and swaps one that was taken', async () => {
    await open();
    await cap('Hold on: Space');
    expect(said()).toContain('Press a key or mouse button: Hold on');
    await key('KeyJ');
    expect(ui.store.controls.bindings.value.desk.transit.anchor).toEqual(['KeyJ', 'Mouse0']);
    await cap('Hold on: J');
    await mouse(2);
    const { transit } = ui.store.controls.bindings.value.desk;
    expect(transit.anchor).toEqual(['Mouse2', 'Mouse0']);
    expect(transit.boost).toEqual(['ShiftLeft', 'ShiftRight', 'KeyJ']);
    expect(said()).toBe('Hold on: Right mouse. Boost now has Shift, J.');
  });

  it('names the button that takes a key away as it is printed on the controller', async () => {
    plugIn();
    await open();
    await tab('pad');
    await wait();
    expect(said()).toContain('Square takes one away');
  });

  it('binds the back button of the mouse without going back a page', async () => {
    await open();
    await cap('Dodge: Space');
    await send(new MouseEvent('mousedown', { button: 3, bubbles: true, cancelable: true }));
    const release = new MouseEvent('mouseup', { button: 3, bubbles: true, cancelable: true });
    await send(release);
    await wait(1);
    expect(ui.store.controls.bindings.value.desk.cruise.dodge[0]).toBe('Mouse3');
    expect(release.defaultPrevented).toBe(true);
  });

  it('takes keys that steer the menu, and Escape only gives up', async () => {
    await open();
    const before = ui.store.controls.bindings.value;
    await cap('Dodge: Space');
    await key('Escape');
    expect(ui.store.controls.bindings.value).toBe(before);
    expect(ui.text('h2')).toBe('Controls');
    await cap('Dodge: Space');
    await key('KeyP');
    expect(said()).toContain('kept free');
    await key('ArrowDown');
    expect(ui.store.controls.bindings.value.desk.cruise.dodge[0]).toBe('ArrowDown');
    await key('Escape');
    expect(ui.text('h2')).toBe('Settings');
  });

  it('takes a key away, but never the last one, and resets', async () => {
    await open();
    ui.button('Dodge: Space. Change it').focus();
    await key('Delete');
    expect(ui.store.controls.bindings.value.desk.cruise.dodge).toEqual(['Mouse0']);
    ui.button('Dodge: Left mouse. Change it').focus();
    await key('Delete');
    expect(said()).toBe('Dodge needs at least one.');
    await ui.click(ui.button('Reset keyboard and mouse'));
    expect(ui.store.controls.bindings.value.desk.cruise.dodge).toEqual(['Space', 'Mouse0']);
  });

  it('binds controller buttons and sticks under the names of that controller', async () => {
    plugIn();
    await open();
    await tab('pad');
    await wait();
    // The button that chose the row is still down, and must not become the binding.
    pad.buttons[0]!.pressed = true;
    await cap('Dodge: Cross');
    await wait();
    expect(said()).toContain('Press a button or push a stick: Dodge');
    pad.buttons[0]!.pressed = false;
    await wait();
    await press(4);
    expect(said()).toBe('Dodge: L1.');
    await cap('Nose up: Left stick ↑');
    pad.axes[3] = -0.9;
    await wait();
    pad.axes[3] = 0;
    await wait();
    const { cruise } = ui.store.controls.bindings.value.pad;
    expect(cruise.dodge).toEqual(['Pad4', 'Pad5']);
    expect(cruise.up).toEqual(['Axis3-']);
    await cap('Dodge: L1');
    await press(9);
    expect(ui.store.controls.bindings.value.pad.cruise.dodge).toEqual(['Pad4', 'Pad5']);
    // The Menu button that gave up did not also leave the screen.
    expect(ui.text('h2')).toBe('Controls');
    await tab('xbox');
    expect(ui.button('Dodge: LB. Change it')).toBeTruthy();
  });

  it('changes what the hints say at once', async () => {
    await open();
    await cap('Hold on: Space');
    await key('KeyJ');
    await key('Escape');
    await key('Escape');
    await act(() => {
      ui.store.mode.value = 'transit';
    });
    expect(ui.text('.key-strip.is-on')).toContain('Hold J to tether');
  });
});
