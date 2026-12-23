import '../tokens.css';
import { h, render } from 'preact';
import type { Speaker } from '@/content/types';
import type { Hole } from './place';
import { Spotlight } from './view';

const TUNING = {
  /** Air between a thing and the edge of the light on it, CSS pixels. */
  air: 10,
  round: 14,
  /** A press or an action ends a lesson from this long after it opened, so nobody passes one by reflex. */
  minSeconds: 0.35,
  skipCode: 'KeyT',
  skipKey: 'T',
};

/** Something on the page, in CSS pixels from the mount's top left. `round` lights a circle around it. */
export interface Target {
  x: number;
  y: number;
  w: number;
  h: number;
  round?: boolean;
}

export interface Lesson {
  id: string;
  text: string | (() => string);
  /** Name of the key to use, shown on a key cap: "Hold [Space]". A function can name the device in use. */
  key?: string | (() => string);
  /** The word before the key. */
  verb?: string;
  speaker?: Speaker;
  /** An action the page reports with `did`, a number of real seconds, or any key or click. */
  until: { action: string } | { seconds: number } | { key: true };
  /** Names of one or two things to point at in turn. They are passed to `target`. Default: the lesson's id. */
  pointAt?: readonly string[];
  /** Seconds each of several things is lit before the light moves on. */
  turnSeconds?: number;
}

export interface GuideOptions {
  /** Covers the area that goes dark. It has to be positioned. */
  mount: HTMLElement;
  lessons: readonly Lesson[];
  /** Where a thing is now. Asked on every frame of a lesson. */
  target(name: string): Target | null;
  /** What the skip control is called on the device in use. The guide itself listens for T on the keyboard. */
  skipKey?(): string;
  onFreeze(id: string): void;
  onResume(id: string, skipped: boolean): void;
}

export interface GuideHandle {
  /** Stops the page and explains one thing. Returns false when it was given before or another one is open. */
  show(id: string): boolean;
  /** Reports what the player did. Returns true when the open lesson was waiting for it. */
  did(action: string): boolean;
  /** Call for every drawn frame, with the real seconds since the last one. */
  frame(seconds: number): void;
  readonly active: string | null;
  /** Ends the open lesson. For a control the guide does not listen to, such as a button of a controller. */
  skip(): void;
  /** The same as any key: ends a lesson that waits for one. */
  press(): void;
  /** Ends the open lesson, and none is given after it. One key or the button on the card skips only the open one. */
  skipAll(): void;
  dispose(): void;
}

/**
 * Freeze and point, without the game around it: it dims a page but for one thing, says one sentence and waits.
 * It has no clock of its own. The page stops in `onFreeze`, goes on in `onResume` and calls `frame`.
 */
export function createGuide({
  mount,
  lessons,
  target,
  skipKey = () => TUNING.skipKey,
  onFreeze,
  onResume,
}: GuideOptions): GuideHandle {
  const given = new Set<string>();
  const host = document.createElement('div');
  host.className = 'guide-host';
  mount.append(host);
  let open: Lesson | null = null;
  let age = 0;

  const draw = () => {
    if (!open) {
      render(null, host);
      return;
    }
    const { id, speaker, text, key, verb = 'Press', until, pointAt = [id], turnSeconds = 2 } = open;
    const turn = Math.min(pointAt.length - 1, Math.floor(age / turnSeconds));
    const at = target(pointAt[turn] ?? id);
    const skip = h(
      'button',
      { type: 'button', class: 'stop-skip', tabIndex: -1, onClick: () => close(true) },
      'Skip',
      h('kbd', null, skipKey()),
    );
    const label = named(key) ?? ('key' in until ? 'any key' : null);
    render(
      h(
        Spotlight,
        {
          speaker,
          text: named(text),
          hole: at && holeAround(at),
          view: { w: mount.clientWidth, h: mount.clientHeight },
          skip,
        },
        label && h('p', { class: 'stop-do' }, `${verb} `, h('kbd', null, label)),
      ),
      host,
    );
  };

  const close = (skipped: boolean) => {
    const id = open?.id;
    open = null;
    draw();
    if (id !== undefined) onResume(id, skipped);
  };
  function skipAll() {
    for (const lesson of lessons) given.add(lesson.id);
    if (open) close(true);
  }
  const press = () => {
    if (open && 'key' in open.until && age >= TUNING.minSeconds) close(false);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !open) return;
    if (e.code === TUNING.skipCode) close(true);
    else press();
  };
  const onPointer = (e: PointerEvent) => {
    // The skip button speaks for itself.
    if (!(e.target instanceof Element && e.target.closest('.stop-skip'))) press();
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', onPointer);

  return {
    show(id) {
      const lesson = lessons.find((l) => l.id === id);
      if (!lesson || open || given.has(id)) return false;
      given.add(id);
      open = lesson;
      age = 0;
      onFreeze(id);
      draw();
      return true;
    },
    did(action) {
      if (!open || !('action' in open.until) || open.until.action !== action) return false;
      if (age < TUNING.minSeconds) return false;
      close(false);
      return true;
    },
    frame(seconds) {
      if (!open) return;
      age += seconds;
      if ('seconds' in open.until && age >= open.until.seconds) close(false);
      else draw();
    },
    get active() {
      return open?.id ?? null;
    },
    skip() {
      if (open) close(true);
    },
    press,
    skipAll,
    dispose() {
      open = null;
      render(null, host);
      host.remove();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    },
  };
}

/** Asked for every frame, so the name changes with the device. */
function named<T extends string | undefined>(name: T | (() => string)): T | string {
  return typeof name === 'function' ? name() : name;
}

function holeAround({ x, y, w, h: height, round = false }: Target): Hole {
  const { air } = TUNING;
  if (!round)
    return { x: x - air, y: y - air, w: w + 2 * air, h: height + 2 * air, round: TUNING.round };
  const r = Math.max(w, height) / 2 + air;
  return { x: x + w / 2 - r, y: y + height / 2 - r, w: 2 * r, h: 2 * r, round: r };
}
