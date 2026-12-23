import { signal } from '@preact/signals';
import type { QualitySettings, UiActions } from '@/contracts';
import type { UiStore } from '@/ui';
import { createControls } from '@/ui/bindings';
import { EMPTY_HUD } from './hud';

/** The live store behind the interface. `actions` is filled in once the game exists. */
export function createStore(
  quality: QualitySettings,
  volumes = { master: 0.8, music: 0.7, sfx: 0.9 },
  controls = createControls(),
): UiStore {
  return {
    mode: signal('boot'),
    hud: signal(EMPTY_HUD),
    data: signal({ run: null, map: null, offer: null, nextSystem: null }),
    quality: signal(quality),
    volumes: signal(volumes),
    paused: signal(false),
    toasts: signal([]),
    choosingLane: signal(false),
    controls,
    actions: {} as UiActions,
  };
}
