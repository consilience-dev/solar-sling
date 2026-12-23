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

  it('never pauses the title', async () => {
    const pause = vi.spyOn(store.actions, 'pause');
    await press('Escape');
    expect(pause).not.toHaveBeenCalled();
  });
});

it('stops listening after unmount', async () => {
  await setMode('transit');
  unmount();
  await press('Escape');
  expect(store.paused.value).toBe(false);
});
