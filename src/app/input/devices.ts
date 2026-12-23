import type { InputState } from './state';

const TUNING = {
  /** Two taps this close together in time (ms) and place (px) are a double tap. */
  doubleTapMs: 280,
  doubleTapPx: 80,
};

/** Listens to keyboard, mouse, touch and gamepad and feeds `state`. */
export interface Devices {
  /** Reads the gamepad. Call once per rendered frame. */
  poll(): void;
  dispose(): void;
}

export function connectDevices(
  surface: HTMLElement,
  state: InputState,
  /** True while the ship is under control. Menus keep their own keys. */
  isFlying: () => boolean,
): Devices {
  const listeners = new AbortController();
  const { signal } = listeners;
  let primary: { id: number; x: number; y: number } | null = null;
  let lastTap = { time: Number.NEGATIVE_INFINITY, x: 0, y: 0 };

  const noteTap = (e: PointerEvent) => {
    const near = Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < TUNING.doubleTapPx;
    if (near && e.timeStamp - lastTap.time < TUNING.doubleTapMs)
      state.doubleTap(e.clientX < window.innerWidth / 2 ? -1 : 1);
    lastTap = { time: e.timeStamp, x: e.clientX, y: e.clientY };
  };

  const boundKeys = () =>
    [...Object.values(state.bindings.transit), ...Object.values(state.bindings.cruise)].flat();

  window.addEventListener(
    'keydown',
    (e) => {
      if (!isFlying() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!boundKeys().includes(e.code)) return;
      e.preventDefault();
      if (!e.repeat) state.key(e.code, true);
    },
    { signal },
  );
  window.addEventListener('keyup', (e) => state.key(e.code, false), { signal });
  window.addEventListener(
    'blur',
    () => {
      primary = null;
      state.reset();
    },
    { signal },
  );

  surface.addEventListener(
    'pointerdown',
    (e) => {
      if (!isFlying()) return;
      if (e.button === 2) state.secondaryButton(true);
      if (e.button !== 0) return;
      if (e.pointerType === 'touch') noteTap(e);
      if (primary) {
        if (e.pointerId !== primary.id) state.secondFinger();
        return;
      }
      primary = { id: e.pointerId, x: e.clientX, y: e.clientY };
      state.pointer(true, e.pointerType === 'touch');
    },
    { signal },
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') {
        const half = window.innerHeight / 2 || 1;
        state.mouseAt((e.clientX - window.innerWidth / 2) / half, (e.clientY - half) / half);
      } else if (e.pointerId === primary?.id) {
        state.drag(e.clientX - primary.x, e.clientY - primary.y);
      }
    },
    { signal },
  );
  const release = (e: PointerEvent) => {
    if (e.button === 2) {
      state.secondaryButton(false);
      return;
    }
    if (e.pointerId !== primary?.id) return;
    primary = null;
    state.pointer(false, false);
  };
  window.addEventListener('pointerup', release, { signal });
  window.addEventListener('pointercancel', release, { signal });
  surface.addEventListener(
    'wheel',
    (e) => {
      if (!isFlying()) return;
      e.preventDefault();
      if (e.deltaY !== 0) state.wheel(e.deltaY < 0 ? 1 : -1);
    },
    { signal, passive: false },
  );
  surface.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

  return {
    poll() {
      const pad = navigator.getGamepads?.().find((p) => p?.connected);
      if (pad)
        state.pad(
          pad.axes,
          pad.buttons.map((b) => b.pressed),
        );
    },
    dispose: () => listeners.abort(),
  };
}
