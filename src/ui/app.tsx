import './fonts';
import './tokens.css';
import './base.css';
import { useComputed, useSignal, useSignalEffect } from '@preact/signals';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { GameMode } from '@/contracts';
import { type Overlay, UiContext } from './context';
import { Hud } from './hud';
import { createNav, type Nav } from './nav';
import { ArrivalScreen } from './screens/arrival';
import { CodexScreen } from './screens/codex';
import { ControlsScreen } from './screens/controls';
import { EndingScreen } from './screens/ending';
import { MapScreen } from './screens/map';
import { PauseScreen } from './screens/pause';
import { SettingsScreen } from './screens/settings';
import { TitleScreen } from './screens/title';
import { UpgradeScreen } from './screens/upgrade';
import type { UiStore } from './store';
import { ToastLayer } from './toasts';
import { KeyStrip, SchoolScreen, StopLayer, TagLayer, TutorialLayer } from './tutorial';

/** Modes in which a run is under way, so the pause screen makes sense. */
const PAUSABLE: ReadonlySet<GameMode> = new Set<GameMode>([
  'map',
  'cruise',
  'transit',
  'upgrade',
  'finale',
]);

function ModeScreen({ mode }: { mode: GameMode }) {
  switch (mode) {
    case 'title':
      return <TitleScreen />;
    case 'map':
      return <MapScreen />;
    case 'upgrade':
      return <UpgradeScreen />;
    case 'ending':
      return <EndingScreen />;
    case 'cruise':
    case 'transit':
    case 'finale':
      return (
        <>
          <Hud />
          <ArrivalScreen />
        </>
      );
    case 'boot':
      return null;
  }
}

export function App({
  store,
  initialOverlay = null,
}: {
  store: UiStore;
  initialOverlay?: Overlay | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const nav = useRef<Nav | null>(null);
  const overlay = useSignal<Overlay | null>(initialOverlay);
  const context = useMemo(
    () => ({ store, overlay, syncFocus: () => nav.current?.sync() }),
    [store, overlay],
  );

  const mode = store.mode.value;
  const paused = useComputed(() => store.paused.value && PAUSABLE.has(store.mode.value)).value;
  const open = overlay.value;
  const stops = Boolean(store.tutorial?.stop.value);

  // An overlay belongs to the mode it was opened in.
  const openedIn = useRef(store.mode.peek());
  useSignalEffect(() => {
    if (store.mode.value === openedIn.current) return;
    openedIn.current = store.mode.value;
    overlay.value = null;
  });

  // Layout effects, so the listeners go away in the same step as the interface.
  useLayoutEffect(() => {
    if (!root.current) return;
    const created = createNav(root.current, {
      onPause: () => {
        if (PAUSABLE.has(store.mode.peek()) && overlay.peek() === null)
          store.actions.pause(!store.paused.peek());
      },
    });
    nav.current = created;
    return () => created.dispose();
  }, [store, overlay]);
  // Focus follows every change of screen.
  useLayoutEffect(() => nav.current?.sync(), [mode, paused, open, stops]);

  const close = () => {
    overlay.value = null;
  };
  /** The controls are a page of the settings. */
  const toSettings = () => {
    overlay.value = 'settings';
  };
  return (
    <UiContext.Provider value={context}>
      <div
        class="ui-root"
        ref={root}
        data-mode={mode}
        data-calm={store.quality.value.reducedFlashing ? '' : undefined}
      >
        <div class="ui-layer" inert={paused || open !== null || stops}>
          {PAUSABLE.has(mode) && <TagLayer />}
          <ModeScreen mode={mode} />
          {PAUSABLE.has(mode) && (
            <div class="side-lane" data-mode={mode}>
              <TutorialLayer />
              <ToastLayer />
            </div>
          )}
          {PAUSABLE.has(mode) && <KeyStrip />}
        </div>
        <div class="ui-layer ui-layer--stop" inert={paused || open !== null}>
          <StopLayer />
        </div>
        {paused && (
          <div class="ui-layer" inert={open !== null}>
            <PauseScreen />
          </div>
        )}
        {open === 'settings' && <SettingsScreen onClose={close} />}
        {open === 'controls' && <ControlsScreen onClose={toSettings} />}
        {open === 'codex' && <CodexScreen onClose={close} />}
        {open === 'school' && store.tutorial && (
          <SchoolScreen tutorial={store.tutorial} onClose={close} />
        )}
      </div>
    </UiContext.Provider>
  );
}
