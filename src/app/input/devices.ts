import { readPad } from '@/ui/bindings/pads';
import type { InputState } from './state';

const TUNING = {
  /** Two taps this close together in time (ms) and place (px) are a double tap. */
  doubleTapMs: 280,
  doubleTapPx: 80,
};

/** Codes of the mouse buttons, by their bit in `PointerEvent.buttons`. */
const MOUSE_BITS = ['Mouse0', 'Mouse2', 'Mouse1', 'Mouse3', 'Mouse4'];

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

  const isBound = (code: string) => {
    const { transit, cruise } = state.bindings.desk;
    return [transit, cruise].some((mode) => Object.values(mode).flat().includes(code));
  };

  /**
   * Compared bit by bit, because a second mouse button pressed beside a held one comes as a move,
   * not as a new `pointerdown`.
   */
  let mouseBits = 0;
  const readMouse = (e: PointerEvent) => {
    const canPress = isFlying() && e.target instanceof Node && surface.contains(e.target);
    MOUSE_BITS.forEach((code, i) => {
      const isDown = (e.buttons & (1 << i)) !== 0;
      if (isDown === ((mouseBits & (1 << i)) !== 0)) return;
      if (!isDown) state.key(code, false);
      else if (canPress) state.key(code, true);
    });
    mouseBits = e.buttons;
  };
  /** Middle and side buttons scroll the page or leave it. A bound one never does, in menus and on pause too. */
  const keepOnPage = (e: MouseEvent) => {
    const { common } = state.bindings.desk;
    const code = `Mouse${e.button}`;
    if (e.button !== 0 && (isBound(code) || common.skip.includes(code))) e.preventDefault();
  };
  for (const type of ['mousedown', 'mouseup', 'auxclick'] as const)
    window.addEventListener(type, keepOnPage, { signal });

  window.addEventListener(
    'keydown',
    (e) => {
      if (!isFlying() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!isBound(e.code)) return;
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

  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse') return readMouse(e);
      if (e.button !== 0 || !isFlying()) return;
      if (!(e.target instanceof Node && surface.contains(e.target))) return;
      noteTap(e);
      if (primary) {
        if (e.pointerId !== primary.id) state.secondFinger();
        return;
      }
      primary = { id: e.pointerId, x: e.clientX, y: e.clientY };
      state.finger(true);
    },
    { signal },
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') {
        readMouse(e);
        const half = window.innerHeight / 2 || 1;
        state.mouseAt((e.clientX - window.innerWidth / 2) / half, (e.clientY - half) / half);
      } else if (e.pointerId === primary?.id) {
        state.drag(e.clientX - primary.x, e.clientY - primary.y);
      }
    },
    { signal },
  );
  const release = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return readMouse(e);
    if (e.pointerId !== primary?.id) return;
    primary = null;
    state.finger(false);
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
      const pad = readPad();
      if (pad)
        state.pad(
          pad.axes,
          pad.buttons.map((b) => b.pressed),
        );
    },
    dispose: () => listeners.abort(),
  };
}
