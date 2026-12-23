// @vitest-environment happy-dom
import { signal } from '@preact/signals';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CODEX, codexEntry, UI } from '@/content';
import type { Overlay } from '../../context';
import { type Mounted, mountForTest } from '../../test-utils';
import { announceCodex, codexUnlocked, openCodex } from './index';
import { hasPlate } from './plates';
import { codexPage } from './state';

const ALL = CODEX.map((entry) => entry.key);
let ui: Mounted;

beforeEach(() => {
  codexUnlocked.value = ALL;
  codexPage.value = null;
});
afterEach(() => ui?.unmount());

const open = async () => {
  ui = await mountForTest();
  await ui.click(ui.button('Codex'));
};
const items = () => [...ui.root.querySelectorAll<HTMLElement>('.codex-item')];

describe('the codex', () => {
  it('has a picture and a line in the list for every entry', async () => {
    for (const key of ALL) expect(hasPlate(key), key).toBe(true);
    await open();
    expect(items()).toHaveLength(CODEX.length);
    expect(ui.text('.codex-list header')).toContain(`${CODEX.length} of ${CODEX.length}`);
  });

  it('shows everything about the chosen page', async () => {
    await open();
    const entry = codexEntry('xrayBinary')!;
    await ui.click(items().find((b) => b.textContent === entry.title)!);
    const page = ui.text('.codex-page');
    for (const part of [entry.title, entry.tagline, entry.body, entry.howItPlays, entry.licence!])
      expect(page).toContain(part.replace(/\s+/g, ' '));
    for (const { name, note } of entry.realExamples) {
      expect(page).toContain(name);
      expect(page).toContain(note);
    }
  });

  it('leaves out the honesty line when nothing was bent', async () => {
    codexPage.value = 'hotJupiter';
    await open();
    expect(ui.text('.codex-page')).not.toContain(UI.codex.licence);
  });

  it('gives nothing away about a place not yet visited', async () => {
    codexUnlocked.value = ['sunlike'];
    codexPage.value = 'pulsar';
    await open();
    const entry = codexEntry('pulsar')!;
    expect(ui.text('.codex-page')).toContain('Not yet visited');
    expect(ui.text('.codex-page')).not.toContain(entry.tagline);
    expect(ui.text('.codex-list')).not.toContain(entry.title);
    expect(ui.text('.codex-list header')).toContain('1 of');
    // The page fills in as soon as it is earned.
    await act(() => {
      codexUnlocked.value = ['sunlike', 'pulsar'];
    });
    expect(ui.text('.codex-page')).toContain(entry.tagline);
  });

  it('turns pages in both directions, round the ends', async () => {
    await open();
    const title = () => ui.text('.codex-page h3');
    const first = title();
    await ui.click(ui.button('Next'));
    expect(title()).not.toBe(first);
    await ui.click(ui.button('Previous'));
    expect(title()).toBe(first);
    await ui.click(ui.button('Previous'));
    expect(title()).toBe(codexEntry('the-diner')!.title);
  });

  it('closes with the button', async () => {
    await open();
    await ui.click(ui.button('Close'));
    expect(ui.root.querySelector('.codex-book')).toBeNull();
  });
});

describe('opening and announcing', () => {
  it('opens from the pause menu', async () => {
    ui = await mountForTest((s) => {
      s.mode.value = 'transit';
      s.paused.value = true;
    });
    await ui.click(ui.button('Codex'));
    expect(ui.root.querySelector('.codex-book')).toBeTruthy();
  });

  it('opens on the page asked for', () => {
    const overlay = signal<Overlay | null>(null);
    openCodex(overlay, 'pulsar');
    expect(overlay.value).toBe('codex');
    expect(codexPage.value).toBe('pulsar');
  });

  it('announces a known page once and ignores unknown keys', async () => {
    ui = await mountForTest();
    announceCodex(ui.store, 'pulsar');
    announceCodex(ui.store, 'no-such-page');
    expect(ui.store.toasts.value).toMatchObject([{ text: 'New codex page', detail: 'Pulsar' }]);
    expect(codexPage.value).toBe('pulsar');
  });
});
