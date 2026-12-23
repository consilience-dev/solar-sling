// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameMode } from '@/contracts';
import { createMockStore, mountUi, type UiStore } from './store';

let root: HTMLElement;
let store: UiStore;
let unmount: () => void;

beforeEach(async () => {
  root = document.createElement('div');
  document.body.append(root);
  store = createMockStore();
  await act(() => {
    unmount = mountUi(root, store);
  });
});
afterEach(() => {
  unmount();
  root.remove();
});

const top = () => [...root.querySelectorAll('[data-nav-scope]')].at(-1)?.getAttribute('aria-label');
const press = (key: string) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
  });
const setMode = (mode: GameMode) =>
  act(() => {
    store.mode.value = mode;
  });
const click = (text: string) =>
  act(() => {
    [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)?.click();
  });

describe('router', () => {
  it.each([
    ['title', 'Solar Sling'],
    ['map', 'Galaxy map'],
    ['upgrade', 'Upgrades'],
    ['ending', 'Run over'],
    ['transit', undefined],
    ['cruise', undefined],
    ['boot', undefined],
  ] as const)('%s shows %s', async (mode, label) => {
    await setMode(mode);
    expect(top()).toBe(label);
  });

  it('opens settings over the title and Escape returns focus to where it was', async () => {
    await click('Settings');
    expect(top()).toBe('Settings');
    expect(document.activeElement?.closest('[data-nav-scope]')?.getAttribute('aria-label')).toBe(
      'Settings',
    );
    await press('Escape');
    expect(top()).toBe('Solar Sling');
    expect(document.activeElement?.closest('[data-nav-scope]')?.getAttribute('aria-label')).toBe(
      'Solar Sling',
    );
  });

  it('closes an overlay when the mode changes', async () => {
    await click('Settings');
    await setMode('map');
    expect(top()).toBe('Galaxy map');
  });
});

describe('pause', () => {
  it('toggles with Escape while flying and drops focus on resume', async () => {
    await setMode('transit');
    await press('Escape');
    expect(store.paused.value).toBe(true);
    expect(top()).toBe('Paused');
    await press('Escape');
    expect(store.paused.value).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it('asks for a click while the page cannot hear the keyboard', async () => {
    const hint = () => root.querySelector('.title-focus');
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    await act(() => void window.dispatchEvent(new Event('blur')));
    expect(hint()).not.toBeNull();
    hasFocus.mockReturnValue(true);
    await act(() => void window.dispatchEvent(new Event('focus')));
    expect(hint()).toBeNull();
    hasFocus.mockRestore();
  });

  it('never pauses the title', async () => {
    const pause = vi.spyOn(store.actions, 'pause');
    await press('Escape');
    expect(pause).not.toHaveBeenCalled();
  });
});

describe('input held while a screen opens', () => {
  const key = (type: string, init: KeyboardEventInit) => {
    const e = new KeyboardEvent(type, { cancelable: true, bubbles: true, ...init });
    (document.activeElement ?? document.body).dispatchEvent(e);
    return e;
  };

  it.each([
    [' ', 'Space'],
    ['Enter', 'Enter'],
  ])('auto-repeat of %j never reaches the focused button', async (k, code) => {
    await setMode('transit');
    expect(key('keydown', { key: k, code }).defaultPrevented).toBe(false);
    await setMode('upgrade');
    expect(document.activeElement?.tagName).toBe('BUTTON');
    expect(key('keydown', { key: k, code, repeat: true }).defaultPrevented).toBe(true);
    key('keyup', { key: k, code });
    expect(key('keydown', { key: k, code }).defaultPrevented).toBe(false);
  });

  it('a held steering arrow does not move focus until it is pressed again', async () => {
    await setMode('transit');
    key('keydown', { key: 'ArrowRight', code: 'ArrowRight' });
    await act(() => {
      store.paused.value = true;
    });
    const first = document.activeElement;
    key('keydown', { key: 'ArrowRight', code: 'ArrowRight', repeat: true });
    expect(document.activeElement).toBe(first);
    key('keydown', { key: 'ArrowRight', code: 'ArrowRight' });
    expect(document.activeElement).not.toBe(first);
  });

  it('a held gamepad stick does not move focus until it is moved again', async () => {
    let frame: FrameRequestCallback = () => {};
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frame = cb;
      return 1;
    });
    const pad = { connected: true, axes: [1, 0], buttons: [] };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] });
    try {
      window.dispatchEvent(new Event('gamepadconnected'));
      const poll = frame;
      await setMode('transit');
      poll(0);
      await act(() => {
        store.paused.value = true;
      });
      const first = document.activeElement;
      poll(16);
      poll(2000);
      expect(document.activeElement).toBe(first);
      pad.axes = [0, 0];
      poll(2016);
      pad.axes = [1, 0];
      poll(2032);
      expect(document.activeElement).not.toBe(first);
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(navigator, 'getGamepads');
    }
  });
});

it('stops listening after unmount', async () => {
  await setMode('transit');
  unmount();
  await press('Escape');
  expect(store.paused.value).toBe(false);
});
