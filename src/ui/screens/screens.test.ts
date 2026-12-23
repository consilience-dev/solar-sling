// @vitest-environment happy-dom
import { signal } from '@preact/signals';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashString } from '@/core';
import { createMockStore } from '../store';
import { type Mounted, mountForTest } from '../test-utils';
import { parseSeed } from './title/seed';

let ui: Mounted;
afterEach(() => ui.unmount());

const input = (label: string) => {
  const row = [...ui.root.querySelectorAll('label')].find((l) => l.textContent?.startsWith(label));
  const found = row?.querySelector('input');
  if (!found) throw new Error(`no input '${label}'`);
  return found;
};
const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
/** Presses on at the goal card, which ignores a press that comes too soon. */
const go = async () => {
  const now = performance.now();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(now + 1000);
  await ui.click(ui.button('Go'));
  clock.mockRestore();
};
const focused = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement
    ? (el.closest('label')?.querySelector('b')?.textContent ?? el.type)
    : el?.textContent?.trim();
};

describe('title', () => {
  it('starts a run with the chosen options', async () => {
    ui = await mountForTest();
    const start = vi.spyOn(ui.store.actions, 'startRun');
    await ui.click(input('Extra Spicy'));
    await ui.click(input('Snack Run'));
    await type(input('Seed'), '12345');
    await ui.click(ui.button('New Run'));
    expect(start, 'the goal is shown first').not.toHaveBeenCalled();
    await go();
    expect(start).toHaveBeenCalledWith({
      seed: 12345,
      difficulty: 'spicy',
      length: 'snack',
      daily: false,
    });
  });

  it('starts without form submission, which sandboxed frames block', async () => {
    ui = await mountForTest();
    const start = vi.spyOn(ui.store.actions, 'startRun').mockImplementation(() => {});
    ui.root.querySelector('form')!.addEventListener('submit', (e) => e.stopImmediatePropagation(), {
      capture: true,
    });
    await ui.click(ui.button('New Run'));
    await go();
    await ui.press('Escape');
    await type(input('Seed'), 'burger');
    input('Seed').focus();
    await ui.press('Enter');
    await go();
    expect(start.mock.calls.map(([c]) => c.seed)).toEqual([null, parseSeed('burger')]);
  });

  it('offers to continue only while a run is open', async () => {
    ui = await mountForTest();
    expect(() => ui.button('Continue')).toThrow();
    ui.unmount();
    const resume = vi.fn();
    const run = signal({ run: createMockStore().data.peek().run! });
    ui = await mountForTest((store) => {
      store.saved = { run, resume };
    });
    expect(focused()).toBe('Continue');
    await ui.click(ui.button('Continue'));
    expect(resume).toHaveBeenCalledOnce();
  });

  it('ignores the seed for a daily run', async () => {
    ui = await mountForTest();
    const start = vi.spyOn(ui.store.actions, 'startRun');
    await type(input('Seed'), '12345');
    await ui.click(ui.button('Daily Run'));
    await go();
    expect(start).toHaveBeenCalledWith({
      seed: null,
      difficulty: 'main',
      length: 'full',
      daily: true,
    });
  });

  it('moves through controls in order; left and right change a choice', async () => {
    ui = await mountForTest();
    expect(focused()).toBe('New Run');
    await ui.press('ArrowDown');
    expect(focused()).toBe('Daily Run');
    for (let i = 0; i < 4; i++) await ui.press('ArrowUp');
    expect(focused()).toBe('Main Course');
    await ui.press('ArrowRight');
    expect(focused()).toBe('Extra Spicy');
    expect(input('Extra Spicy').checked).toBe(true);
    await ui.press('ArrowDown');
    expect(focused()).toBe('Full Course');
  });

  it('treats a choice group as one stop as wide as the group', async () => {
    ui = await mountForTest();
    const place = (el: Element, x: number, y: number, width: number) => {
      el.getBoundingClientRect = () => new DOMRect(x, y, width, 40);
    };
    const [difficulty, length] = ui.root.querySelectorAll('fieldset');
    place(difficulty!, 0, 0, 600);
    place(length!, 0, 60, 600);
    place(input('Seed'), 0, 120, 600);
    await ui.click(input('Appetizer'));
    input('Appetizer').focus();
    await ui.press('ArrowDown');
    expect(focused()).toBe('Full Course');
  });

  it('typing p in the seed field stays in the field', async () => {
    ui = await mountForTest();
    input('Seed').focus();
    const e = new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true });
    input('Seed').dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it('reads seeds as numbers or words', async () => {
    ui = await mountForTest();
    expect(parseSeed('  ')).toBeNull();
    expect(parseSeed('0')).toBe(0);
    expect(parseSeed('4294967296')).toBe(hashString('4294967296'));
    expect(parseSeed(' Burger ')).toBe(parseSeed('burger'));
  });
});

describe('settings', () => {
  it('sends each change to the app', async () => {
    ui = await mountForTest();
    const setQuality = vi.spyOn(ui.store.actions, 'setQuality');
    const setVolumes = vi.spyOn(ui.store.actions, 'setVolumes');
    await ui.click(ui.button('Settings'));
    await ui.click(input('Low'));
    await ui.click(input('Pixel mode'));
    await ui.click(input('Reduce flashing'));
    await type(input('Glow'), '25');
    await type(input('Music'), '10');
    expect(setQuality.mock.calls.map(([q]) => q)).toEqual([
      { tier: 'low' },
      { pixelMode: true },
      { reducedFlashing: true },
      { bloom: 0.25 },
    ]);
    expect(setVolumes).toHaveBeenCalledWith({ master: 0.8, music: 0.1, sfx: 0.9 });
    expect(ui.root.querySelector('[data-calm]')).not.toBeNull();
  });

  it('down visits every control in order, whatever the columns', async () => {
    ui = await mountForTest();
    await ui.click(ui.button('Settings'));
    for (const el of ui.root.querySelectorAll('input')) {
      el.getBoundingClientRect = () => new DOMRect(0, 0, 100, 40);
    }
    const seen: string[] = [];
    for (let i = 0; i < 10; i++) {
      await ui.press('ArrowDown');
      seen.push(document.activeElement?.closest('.field-row')?.textContent ?? focused() ?? '');
    }
    expect(seen.map((s) => s.replace(/\d+$/, ''))).toEqual([
      'High',
      'Glow',
      'Painterly brush strokes',
      'Pixel mode',
      'Exact physics brightnessTrue to relativity: blinding ahead, black behind',
      'Master',
      'Music',
      'Effects',
      'Reduce flashing',
      'Screen shake',
    ]);
  });

  it('down on the last control scrolls to the text below it', async () => {
    ui = await mountForTest();
    await ui.click(ui.button('Settings'));
    const body = ui.root.querySelector('[data-nav-scroll]')!;
    const scrollBy = vi.fn();
    body.scrollBy = scrollBy;
    // The last control is the way to the page where every key can be changed.
    ui.button('Change controls').focus();
    await ui.press('ArrowDown');
    expect(focused()).toBe('Change controls');
    expect(scrollBy).toHaveBeenCalledWith({ top: 90 });
  });

  it('arrow keys move a slider', async () => {
    ui = await mountForTest();
    await ui.click(ui.button('Settings'));
    input('Master').focus();
    await ui.press('ArrowLeft');
    expect(ui.store.volumes.value.master).toBe(0.75);
  });
});

describe('pause', () => {
  it('asks before abandoning, and Escape backs out of the question', async () => {
    ui = await mountForTest((s) => {
      s.mode.value = 'transit';
      s.paused.value = true;
    });
    const abandon = vi.spyOn(ui.store.actions, 'abandonRun');
    await ui.click(ui.button('Abandon run'));
    expect(abandon).not.toHaveBeenCalled();
    expect(focused()).toBe('Keep flying');
    await ui.press('Escape');
    expect(focused()).toBe('Resume');
    expect(ui.store.paused.value).toBe(true);
    await ui.click(ui.button('Abandon run'));
    await ui.click(ui.button('Abandon run'));
    expect(abandon).toHaveBeenCalledOnce();
  });

  it('P closes the pause it opened, on the map too', async () => {
    ui = await mountForTest((s) => {
      s.mode.value = 'map';
    });
    await ui.press('p');
    expect(ui.store.paused.value).toBe(true);
    await ui.press('p');
    expect(ui.store.paused.value).toBe(false);
  });
});
