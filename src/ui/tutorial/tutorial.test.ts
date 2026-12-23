// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HINT_LINES, LESSON_LINES } from '@/content';
import type { GameMode } from '@/contracts';
import { type Mounted, mountForTest } from '../test-utils';
import { createMockTutorial } from './mock';
import type { Prompt } from './model';

const PROMPT: Prompt = {
  line: 'grab',
  note: null,
  tone: 'neutral',
  control: 'anchor',
  now: false,
  step: 1,
  steps: 6,
};

let ui: Mounted;
afterEach(() => ui.unmount());

async function mount(mode: 'transit' | 'title' = 'transit') {
  const tutorial = createMockTutorial();
  tutorial.actions.skip = vi.fn();
  tutorial.actions.startSchool = vi.fn();
  ui = await mountForTest((s) => {
    s.mode.value = mode;
    s.tutorial = tutorial;
  });
  return tutorial;
}

describe('lesson card', () => {
  it('shows who speaks, what to do and which key to use', async () => {
    const tutorial = await mount();
    expect(ui.root.querySelector('.tut-card')).toBeNull();
    await act(() => {
      tutorial.prompt.value = PROMPT;
    });
    expect(ui.text('.tut-text')).toBe(`Zib ${LESSON_LINES.grab.text}`);
    expect(ui.text('.tut-keys')).toBe('Space or Left mouse');
    expect(ui.root.querySelector('.tut-steps')?.getAttribute('aria-label')).toBe('Step 2 of 6');
  });

  it('says so when the moment has come', async () => {
    const tutorial = await mount();
    await act(() => {
      tutorial.prompt.value = { ...PROMPT, line: 'release', note: 'now', tone: 'good', now: true };
    });
    expect(ui.text('.is-now .tut-note')).toBe('Let go now!');
  });

  it('is skipped with T or a click, but not while the game is paused', async () => {
    const tutorial = await mount();
    await act(() => {
      tutorial.prompt.value = PROMPT;
    });
    const pressT = () =>
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', key: 't' }));
      });
    await pressT();
    expect(tutorial.actions.skip).toHaveBeenCalledTimes(1);
    await ui.click(ui.root.querySelector<HTMLElement>('.tut-skip')!);
    expect(tutorial.actions.skip).toHaveBeenCalledTimes(2);
    await act(() => {
      ui.store.paused.value = true;
    });
    await pressT();
    expect(tutorial.actions.skip).toHaveBeenCalledTimes(2);
  });

  it('never takes the keyboard from the ship', async () => {
    const tutorial = await mount();
    await act(() => {
      tutorial.prompt.value = PROMPT;
    });
    expect(ui.root.contains(document.activeElement)).toBe(false);
    expect(ui.root.querySelector<HTMLElement>('.tut-skip')?.tabIndex).toBe(-1);
  });

  it('gives way to a hint and comes back', async () => {
    const tutorial = await mount();
    await act(() => {
      tutorial.prompt.value = PROMPT;
      tutorial.hint.value = 'belt';
    });
    expect(ui.root.querySelectorAll('.tut-card')).toHaveLength(1);
    expect(ui.text('.tut-text')).toBe(`Zib ${HINT_LINES.belt.text}`);
    await act(() => {
      tutorial.hint.value = null;
    });
    expect(ui.text('.tut-text')).toContain(LESSON_LINES.grab.text);
  });
});

describe('Flight School', () => {
  it('opens from the title, replays lessons and switches the flying help', async () => {
    const tutorial = await mount('title');
    await ui.click(ui.button('Flight School'));
    await ui.click(ui.root.querySelector<HTMLElement>('.school-lesson--flight')!);
    expect(tutorial.actions.startSchool).toHaveBeenCalledWith('flight');
    await ui.click(ui.root.querySelector<HTMLElement>('.school [role="switch"]')!);
    expect(tutorial.assists.value.toggleTether).toBe(true);
    await ui.press('Escape');
    expect(ui.root.querySelector('.school')).toBeNull();
  });

  it('keeps notes about things not met yet to itself', async () => {
    const tutorial = await mount('title');
    tutorial.seenHints.value = new Set(['belt']);
    await ui.click(ui.button('Flight School'));
    expect(ui.root.querySelectorAll('.school-notes li:not(.is-locked)')).toHaveLength(1);
    expect(ui.text('.school-notes')).toContain(HINT_LINES.belt.text);
    expect(ui.text('.school-notes')).not.toContain(HINT_LINES.finale.text);
  });
});

describe('key strip', () => {
  const strip = () => ui.root.querySelector('.key-strip.is-on');
  const code = (c: string) =>
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code: c })));
  const setMode = (mode: GameMode) =>
    act(() => {
      ui.store.mode.value = mode;
    });
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('names the keys until each was used, once for systems and once for flights', async () => {
    await mount();
    expect(ui.text('.key-strip.is-on')).toBe('Hold Space to tetherShift to boostA D to steer');
    await code('Space');
    await code('ShiftLeft');
    expect(strip()).not.toBeNull();
    await code('KeyA');
    expect(strip()).toBeNull();
    await setMode('cruise');
    expect(ui.text('.key-strip.is-on')).toBe('Mouse or WASD to steerSpace to dodgeShift to boost');
    await setMode('transit');
    expect(strip()).toBeNull();
  });

  it('waits while the game stands still, and stands beside the hull until more counters come', async () => {
    await mount();
    const tutorial = ui.store.tutorial!;
    await act(() => {
      tutorial.prompt.value = null;
      tutorial.shown.value = new Set(['speed', 'hull']);
      tutorial.stop.value = { text: 'Hold', speaker: 'pilot', subject: null, until: 'anchor' };
    });
    expect(strip()).toBeNull();
    await wait(20_000);
    await act(() => {
      tutorial.stop.value = null;
    });
    expect(strip()?.classList.contains('is-beside')).toBe(true);
    await act(() => {
      tutorial.shown.value = new Set(['speed', 'hull', 'fuel']);
    });
    expect(strip()?.classList.contains('is-beside')).toBe(false);
  });

  it('comes back with the next run', async () => {
    await mount();
    await setMode('ending');
    await setMode('transit');
    expect(strip()).not.toBeNull();
  });

  it('leaves after eight seconds of flying, not of pausing', async () => {
    await mount();
    await act(() => {
      ui.store.paused.value = true;
    });
    await wait(20_000);
    await act(() => {
      ui.store.paused.value = false;
    });
    await wait(7000);
    expect(strip()).not.toBeNull();
    await wait(1200);
    expect(strip()).toBeNull();
  });

  it('gives way to the lesson card, which names the keys itself', async () => {
    const tutorial = await mount();
    await act(() => {
      tutorial.prompt.value = PROMPT;
    });
    await wait(200);
    expect(strip()).toBeNull();
  });
});
