import { computed, type ReadonlySignal, type Signal, signal } from '@preact/signals';
import {
  type Bindings,
  type ControlOptions,
  DEFAULT_BINDINGS,
  DEFAULT_OPTIONS,
  type PadNames,
} from './model';
import { namesForPad } from './names';

/** The player's bindings, live: the controls screen writes them, and the input and every hint read them. */
export interface ControlsStore {
  bindings: Signal<Bindings>;
  options: Signal<ControlOptions>;
  /** What the browser calls the controller in use. Empty until one is seen. */
  padId: Signal<string>;
  padNames: ReadonlySignal<PadNames>;
}

export function createControls(
  bindings: Bindings = structuredClone(DEFAULT_BINDINGS),
  options: ControlOptions = { ...DEFAULT_OPTIONS },
): ControlsStore {
  const chosen = signal(options);
  const padId = signal('');
  return {
    bindings: signal(bindings),
    options: chosen,
    padId,
    padNames: computed(() => {
      const { padNames } = chosen.value;
      return padNames === 'auto' ? namesForPad(padId.value) : padNames;
    }),
  };
}
