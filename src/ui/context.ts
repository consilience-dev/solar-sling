import type { Signal } from '@preact/signals';
import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { UiStore } from './store';

/** Screens opened by the interface itself, on top of whatever the game mode shows. */
export type Overlay = 'settings' | 'controls' | 'codex' | 'school';

export interface UiContextValue {
  store: UiStore;
  overlay: Signal<Overlay | null>;
  /** Moves focus into the top screen. Screens call it when they appear. */
  syncFocus(): void;
}

export const UiContext = createContext<UiContextValue | null>(null);

export function useUi(): UiContextValue {
  const ui = useContext(UiContext);
  if (!ui) throw new Error('UI components must be rendered inside <App>');
  return ui;
}
export const useStore = (): UiStore => useUi().store;
export const useOverlay = (): Signal<Overlay | null> => useUi().overlay;
