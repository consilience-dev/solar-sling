import type { ReadonlySignal, Signal } from '@preact/signals';
import { h, render } from 'preact';
import type {
  GameMode,
  HudModel,
  QualitySettings,
  RunLength,
  RunState,
  UiActions,
  UiData,
} from '@/contracts';
import { App } from './app';
import type { ControlsStore } from './bindings';
import type { Overlay } from './context';
import type { TutorialStore } from './tutorial/model';

export { createMockStore } from './mock';

export interface Toast {
  id: number;
  kind: 'sling' | 'pickup' | 'warning' | 'info' | 'crew';
  text: string;
  detail?: string;
  tone?: 'good' | 'bad' | 'neutral';
  speaker?: 'pilot' | 'navigator' | 'hungry';
}

/** The lengths on offer. A short run has three systems and the Diner, and is what a new player gets. */
export type TripLength = RunLength | 'short';
type StartOptions = Omit<Parameters<UiActions['startRun']>[0], 'length'> & { length: TripLength };
export type StoreActions = Omit<UiActions, 'startRun'> & { startRun(options: StartOptions): void };

/**
 * Everything the interface reads and calls. The app owns the signals.
 * Assign a new object to update one (`hud.value = { ...next }`); mutating in place is not seen.
 */
export interface UiStore {
  mode: Signal<GameMode>;
  hud: Signal<HudModel>;
  data: Signal<UiData>;
  quality: Signal<QualitySettings>;
  volumes: Signal<{ master: number; music: number; sfx: number }>;
  paused: Signal<boolean>;
  toasts: Signal<Toast[]>;
  /** Which keys and buttons do what. */
  controls: ControlsStore;
  /** True while the game waits for a lane into `data.nextSystem`. */
  choosingLane?: Signal<boolean>;
  actions: StoreActions;
  /** Lessons, hints and Flight school. Without it none of them is drawn. */
  tutorial?: TutorialStore;
  /** The length the title has chosen until the player picks another. */
  suggestedTrip?: ReadonlySignal<TripLength>;
  /** The run left open last time, if the app keeps one. */
  saved?: { run: ReadonlySignal<{ run: RunState } | null>; resume(): void };
}

/** Draws the interface into `root` (the page's `#ui` element). Returns unmount. */
export function mountUi(
  root: HTMLElement,
  store: UiStore,
  options: { overlay?: Overlay | undefined } = {},
): () => void {
  render(h(App, { store, initialOverlay: options.overlay ?? null }), root);
  return () => render(null, root);
}
