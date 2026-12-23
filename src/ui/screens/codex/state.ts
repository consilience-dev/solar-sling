import { type Signal, signal } from '@preact/signals';
import { CODEX, codexEntry } from '@/content';
import type { Overlay } from '../../context';
import type { UiStore } from '../../store';
import { pushToast } from '../../toasts/queue';
import { TEXT } from './text';

/** Keys of the pages the crew has earned. All of them until the app loads the player's own list. */
export const codexUnlocked: Signal<string[]> = signal(CODEX.map((entry) => entry.key));

/** The page the book opens on next, or null for the last one read. */
export const codexPage: Signal<string | null> = signal(null);

/** Opens the book on one page, for example from a system on the map. */
export function openCodex(overlay: Signal<Overlay | null>, key: string): void {
  codexPage.value = key;
  overlay.value = 'codex';
}

/** Tells the player about a new page and makes the book open on it. Unknown keys do nothing. */
export function announceCodex(store: UiStore, key: string): void {
  const entry = codexEntry(key);
  if (!entry) return;
  codexPage.value = key;
  pushToast(store, { kind: 'info', text: TEXT.newPage, detail: entry.title, tone: 'good' });
}
