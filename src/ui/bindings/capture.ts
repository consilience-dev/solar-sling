import type { BoundDevice } from './model';
import { readPad } from './pads';

const TUNING = {
  /** How far a stick has to move from where it was, so that a worn one does not answer by itself. */
  push: 0.6,
  pollMs: 16,
};

/** Every `Pad…` and `Axis…` code that is on, given where the axes were at the start. */
function padCodes(pad: Gamepad, rest: readonly number[]): string[] {
  const codes = pad.buttons.flatMap((b, i) => (b.pressed ? [`Pad${i}`] : []));
  pad.axes.forEach((value, i) => {
    if (Math.abs(value) > TUNING.push && Math.abs(value - (rest[i] ?? 0)) > TUNING.push)
      codes.push(`Axis${i}${value > 0 ? '+' : '-'}`);
  });
  return codes;
}

const swallow = (e: Event) => {
  e.preventDefault();
  e.stopImmediatePropagation();
};

/** Letting go of the press that was just taken must not click anything on the screen. */
function swallowRelease(press: Event): void {
  const rest = new AbortController();
  const options = { capture: true, signal: rest.signal };
  if (press instanceof KeyboardEvent) {
    window.addEventListener('keyup', swallow, { ...options, once: true });
    return;
  }
  for (const type of ['click', 'auxclick', 'contextmenu'])
    window.addEventListener(type, swallow, options);
  // The click follows its `mouseup` at once.
  window.addEventListener(
    'mouseup',
    (e) => {
      // Letting go of the mouse's back or forward button would leave the page.
      e.preventDefault();
      setTimeout(() => rest.abort());
    },
    options,
  );
}

/**
 * Waits for the next key, mouse button, wheel notch, controller button or stick push and hands over its
 * code once. Nothing pressed meanwhile reaches the page. Escape, or using the other device, gives up.
 * Returns a function that stops waiting.
 */
export function listen(
  device: BoundDevice,
  onCode: (code: string) => void,
  onCancel: () => void,
): () => void {
  const abort = new AbortController();
  const { signal } = abort;
  const done = (e: Event | null, answer: () => void) => {
    abort.abort();
    clearInterval(timer);
    if (e) swallowRelease(e);
    answer();
  };
  const hear = (e: Event, code: string) => {
    swallow(e);
    done(e, () => (device === 'desk' ? onCode(code) : onCancel()));
  };

  const options = { capture: true, passive: false, signal };
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat) swallow(e);
      else if (e.code === 'Escape') {
        swallow(e);
        done(e, onCancel);
      } else hear(e, e.code);
    },
    options,
  );
  window.addEventListener('mousedown', (e) => hear(e, `Mouse${e.button}`), options);
  window.addEventListener('contextmenu', swallow, options);
  window.addEventListener(
    'wheel',
    (e) => {
      swallow(e);
      if (device === 'desk' && e.deltaY !== 0)
        done(null, () => onCode(e.deltaY < 0 ? 'WheelUp' : 'WheelDown'));
    },
    options,
  );

  // Whatever is held now, such as the button that chose this action, has to be let go first.
  const first = readPad();
  const rest = [...(first?.axes ?? [])];
  const stale = new Set(first ? padCodes(first, []) : []);
  const timer = setInterval(() => {
    const pad = readPad();
    if (!pad) return;
    const on = padCodes(pad, rest);
    for (const code of stale) if (!on.includes(code)) stale.delete(code);
    const code = on.find((c) => !stale.has(c));
    // The Menu button pauses everywhere, so here it means "never mind".
    if (code) done(null, () => (device === 'pad' && code !== 'Pad9' ? onCode(code) : onCancel()));
  }, TUNING.pollMs);
  return () => {
    abort.abort();
    clearInterval(timer);
  };
}
