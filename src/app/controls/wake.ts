/**
 * A browser shows a page no controller until a button is pressed or a stick is pushed, and only while something on the
 * page is asking. A page that first asks when its world has been built misses whatever was pressed before that. So this
 * asks from the first moment on, and goes on asking. Import it first, before anything that takes time to load.
 */
const TUNING = {
  /** Between two looks, ms. A press lasts longer. */
  every: 40,
};

type Source = Pick<Navigator, 'getGamepads'>;

/** What the browser has shown so far. */
export interface Seen {
  state: 'none' | 'seen' | 'blocked';
}

/** Asks for controllers until `stop` is called. */
export function keepAsking(
  source: Source,
  on: (type: 'gamepadconnected' | 'gamepaddisconnected', ask: () => void) => void,
  repeat: (ask: () => void, ms: number) => void,
): Seen {
  const seen: Seen = { state: 'none' };
  const ask = (): void => {
    try {
      const pads = Array.from(source.getGamepads?.() ?? []);
      seen.state = pads.some((pad) => pad?.connected) ? 'seen' : 'none';
    } catch {
      seen.state = 'blocked';
    }
  };
  // With a listener the browser also starts looking again by itself when a hidden page is shown.
  on('gamepadconnected', ask);
  on('gamepaddisconnected', ask);
  repeat(ask, TUNING.every);
  ask();
  return seen;
}

export const controllers: Seen =
  typeof window === 'undefined'
    ? { state: 'none' }
    : keepAsking(
        navigator,
        (type, ask) => window.addEventListener(type, ask),
        (ask, ms) => window.setInterval(ask, ms),
      );
