/** Driving surface for end-to-end tests, exposed as `window.__sling`. */
export interface SlingHooks {
  ready: boolean;
  /** Advances the simulation by `n` fixed ticks. */
  step(n: number): void;
  /** Input applied to following ticks. Typed `unknown` until the input contract lands. */
  setInput(frame: unknown): void;
  /** Current simulation state, or null when no mode is running. */
  getState(): unknown;
  /** Reloads the page into the shot harness. */
  loadShot(id: string): void;
}

declare global {
  interface Window {
    __sling?: SlingHooks;
  }
}

export function installTestHooks(): SlingHooks {
  const hooks: SlingHooks = {
    ready: false,
    step: () => {},
    setInput: () => {},
    getState: () => null,
    loadShot: (id) => {
      window.location.search = `?shot=${encodeURIComponent(id)}`;
    },
  };
  window.__sling = hooks;
  return hooks;
}
