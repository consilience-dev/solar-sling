/**
 * Keyboard and gamepad navigation for every screen. A screen is any element with `data-nav-scope`;
 * the last one in the document is on top and receives input. With none present the player is flying,
 * and only the pause key belongs to the interface. With `data-nav-scope="list"`, up and down follow
 * reading order instead of position.
 */
import { readPad } from './bindings/pads';

const TUNING = {
  /** Sideways distance counts this much more than distance along the pressed direction. */
  sidewaysCost: 2.5,
  stickThreshold: 0.55,
  repeatDelayMs: 380,
  repeatEveryMs: 130,
  sliderSteps: 5,
  scrollPx: 90,
};

export type Direction = 'up' | 'down' | 'left' | 'right';
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** Dispatched on the top screen when the player backs out. */
export const BACK_EVENT = 'ui-back';

const KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
const FOCUSABLE =
  'button:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])';

/** Index of the best box to move to from `from`, or -1 when nothing lies that way. */
export function pickNext(boxes: readonly Box[], from: number, dir: Direction): number {
  const a = boxes[from];
  if (!a) return -1;
  const vertical = dir === 'up' || dir === 'down';
  const sign = dir === 'down' || dir === 'right' ? 1 : -1;
  let best = -1;
  let bestCost = Number.POSITIVE_INFINITY;
  boxes.forEach((b, i) => {
    if (i === from) return;
    const dx = b.x + b.width / 2 - (a.x + a.width / 2);
    const dy = b.y + b.height / 2 - (a.y + a.height / 2);
    const along = (vertical ? dy : dx) * sign;
    const reach = vertical ? (a.height + b.height) / 4 : (a.width + b.width) / 4;
    if (along <= reach) return;
    const gap = vertical
      ? Math.max(0, Math.abs(dx) - (a.width + b.width) / 2)
      : Math.max(0, Math.abs(dy) - (a.height + b.height) / 2);
    const cost = along + gap * TUNING.sidewaysCost + Math.abs(vertical ? dx : dy) * 0.1;
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  });
  return best;
}

const isRadio = (el: Element): el is HTMLInputElement =>
  el instanceof HTMLInputElement && el.type === 'radio';
const isRange = (el: Element | null): el is HTMLInputElement =>
  el instanceof HTMLInputElement && el.type === 'range';
const isText = (el: Element | null): boolean =>
  el instanceof HTMLInputElement && !['radio', 'checkbox', 'range', 'button'].includes(el.type);

/** Focusable controls in reading order; a radio group counts once, through its checked option. */
export function focusables(scope: Element): HTMLElement[] {
  return [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.closest('[inert]') && el.tabIndex !== -1 && (!isRadio(el) || el.checked),
  );
}

export interface NavHandlers {
  /** The player pressed pause (which also ends a pause), or backed out of a screen that has nowhere to go back to. */
  onPause(): void;
}

export interface Nav {
  /** Puts focus into the top screen if it is not already there. Call after screens change. */
  sync(): void;
  dispose(): void;
}

export function createNav(root: HTMLElement, handlers: NavHandlers): Nav {
  const lastFocus = new WeakMap<Element, HTMLElement>();
  const topScope = (): HTMLElement | null =>
    [...root.querySelectorAll<HTMLElement>('[data-nav-scope]')].at(-1) ?? null;

  /** A screen is waiting for a new key or button, so none of them moves or presses anything. */
  const isHeld = () => topScope()?.querySelector('[data-nav-hold]') != null;

  function sync() {
    const scope = topScope();
    const active = document.activeElement;
    if (!scope) {
      // Flying: a leftover focused button would swallow the space bar.
      if (active instanceof HTMLElement && root.contains(active)) active.blur();
      return;
    }
    if (active && scope.contains(active)) return;
    const remembered = lastFocus.get(scope);
    const target =
      remembered && scope.contains(remembered)
        ? remembered
        : (scope.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(scope)[0]);
    target?.focus({ preventScroll: true });
  }

  function adjust(el: Element, dir: Direction): boolean {
    if (dir !== 'left' && dir !== 'right') return false;
    const step = dir === 'right' ? 1 : -1;
    if (isRange(el)) {
      el.value = String(Number(el.value) + step * TUNING.sliderSteps * (Number(el.step) || 1));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    if (isRadio(el)) {
      const group = [
        ...(topScope()?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? []),
      ].filter((r) => r.name === el.name && !r.disabled);
      const next = group[group.indexOf(el) + step];
      if (next) {
        next.click();
        next.focus();
      }
      return true;
    }
    return false;
  }

  function move(dir: Direction) {
    const scope = topScope();
    if (!scope) return;
    root.dataset.input = 'keys';
    const active = document.activeElement;
    if (!active || !scope.contains(active)) return sync();
    if (adjust(active, dir)) return;
    const items = focusables(scope);
    const from = items.indexOf(active as HTMLElement);
    // A radio group is one stop, as wide as the whole group.
    const boxes = items.map((el) =>
      ((isRadio(el) && el.closest('fieldset')) || el).getBoundingClientRect(),
    );
    // Lists, and pages without layout, go in reading order.
    const laidOut = boxes.some((b) => b.width > 0);
    const listed = scope.dataset.navScope === 'list' && (dir === 'up' || dir === 'down');
    const to =
      laidOut && !listed
        ? pickNext(boxes, from, dir)
        : from + (dir === 'down' || dir === 'right' ? 1 : -1);
    const target = items[to];
    if (target) {
      target.focus();
      target.scrollIntoView?.({ block: 'nearest' });
    } else if (dir === 'up' || dir === 'down') {
      // Past the last control there may still be text to read.
      const top = dir === 'down' ? TUNING.scrollPx : -TUNING.scrollPx;
      scope.querySelector('[data-nav-scroll]')?.scrollBy({ top });
    }
  }

  function back() {
    root.dataset.input = 'keys';
    const scope = topScope();
    const handled = scope && !scope.dispatchEvent(new Event(BACK_EVENT, { cancelable: true }));
    if (!handled) handlers.onPause();
  }

  /** The screen each held key was pressed on, so a key held since flying does nothing in a menu. */
  const pressedOn = new Map<string, Element | null>();

  function onKey(e: KeyboardEvent) {
    if (isHeld() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const scope = topScope();
    const dir = KEYS[e.key];
    const typing = isText(document.activeElement);
    if (!e.repeat) pressedOn.set(e.code, scope);
    const activates = !typing && (e.key === ' ' || e.key === 'Enter');
    if (scope && e.repeat && (activates || pressedOn.get(e.code) !== scope)) {
      // Swallowed: auto-repeat must not press or move to anything the player has not chosen.
    } else if (e.key === 'Escape' || (e.key.toLowerCase() === 'p' && !typing)) {
      if (e.repeat) return;
      if (e.key === 'Escape') back();
      else handlers.onPause();
    } else if (scope && dir) {
      if (typing && (dir === 'left' || dir === 'right')) return;
      move(dir);
    } else {
      if (scope && e.key === 'Tab') root.dataset.input = 'keys';
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  const onPointer = () => {
    root.dataset.input = 'pointer';
  };
  const onFocus = (e: FocusEvent) => {
    const scope = (e.target as Element).closest('[data-nav-scope]');
    if (scope) lastFocus.set(scope, e.target as HTMLElement);
  };

  // Gamepad: polled only while one is connected.
  let frame = 0;
  let held: Direction | null = null;
  let repeatAt = 0;
  let before: boolean[] = [];
  let padScope: Element | null = null;
  let wasWaiting = false;

  function padDirection(pad: Gamepad): Direction | null {
    const [x = 0, y = 0] = pad.axes;
    if (pad.buttons[12]?.pressed || y < -TUNING.stickThreshold) return 'up';
    if (pad.buttons[13]?.pressed || y > TUNING.stickThreshold) return 'down';
    if (pad.buttons[14]?.pressed || x < -TUNING.stickThreshold) return 'left';
    if (pad.buttons[15]?.pressed || x > TUNING.stickThreshold) return 'right';
    return null;
  }
  function poll(now: number) {
    const pad = readPad();
    if (!pad) {
      frame = 0;
      return;
    }
    frame = requestAnimationFrame(poll);
    const pressed = pad.buttons.map((b) => b.pressed);
    const hit = (i: number) => pressed[i] === true && before[i] === false;
    const dir = padDirection(pad);
    const scope = topScope();
    if (scope !== padScope) {
      padScope = scope;
      // A stick held since the last screen must be moved again before it counts.
      held = dir;
      repeatAt = Number.POSITIVE_INFINITY;
    }
    // The press that ended the wait may be new to this frame, so one more frame is let go by.
    const isWaiting = isHeld();
    const isDeaf = isWaiting || wasWaiting;
    wasWaiting = isWaiting;
    if (isDeaf) {
      repeatAt = Number.POSITIVE_INFINITY;
    } else if (scope) {
      if (dir && (dir !== held || now >= repeatAt)) {
        repeatAt = now + (dir === held ? TUNING.repeatEveryMs : TUNING.repeatDelayMs);
        move(dir);
      }
      if (hit(0)) {
        root.dataset.input = 'keys';
        const active = document.activeElement;
        if (active instanceof HTMLElement && scope.contains(active)) active.click();
      } else if (hit(1)) back();
    }
    if (hit(9) && !isDeaf) back();
    held = dir;
    before = pressed;
  }
  const onPad = () => {
    if (!frame) frame = requestAnimationFrame(poll);
  };

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', onPointer, true);
  window.addEventListener('gamepadconnected', onPad);
  root.addEventListener('focusin', onFocus);
  if (navigator.getGamepads?.().some((p) => p?.connected)) onPad();

  return {
    sync,
    dispose() {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('gamepadconnected', onPad);
      root.removeEventListener('focusin', onFocus);
      if (frame) cancelAnimationFrame(frame);
    },
  };
}
