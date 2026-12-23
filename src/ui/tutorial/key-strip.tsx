import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { KEY_STRIP } from '@/content';
import { useStore } from '../context';
import { CONTROL_KEYS, useDevice } from './device';
import type { Control, PanelName } from './model';

const TUNING = {
  /** Real seconds of flying after which the strip leaves, used or not. */
  showSeconds: 8,
  pollMs: 100,
  stickMoved: 0.5,
  /** Names shown per control. The settings list has them all. */
  names: { anchor: 1, reel: 1, steer: 1, flightSteer: 2, boost: 1, dodge: 1 } as Record<
    Control,
    number
  >,
};

const ARROWS_SIDE = ['ArrowLeft', 'ArrowRight'];
/** What counts as having used a control: key codes, mouse buttons, gamepad buttons, or the left stick. */
const USED_BY: Record<
  Control,
  { codes?: readonly string[]; button?: number; pads?: readonly number[]; hasStick?: boolean }
> = {
  anchor: { codes: ['Space'], button: 0, pads: [0] },
  dodge: { codes: ['Space'], button: 0, pads: [0] },
  boost: { codes: ['ShiftLeft', 'ShiftRight'], button: 2, pads: [1, 2, 7] },
  steer: { codes: ['KeyA', 'KeyD', ...ARROWS_SIDE], hasStick: true },
  flightSteer: {
    codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', ...ARROWS_SIDE],
    hasStick: true,
  },
  reel: { codes: ['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'] },
};

type StripMode = keyof typeof KEY_STRIP;
const isStripMode = (mode: string): mode is StripMode => mode in KEY_STRIP;
/** Counters that take up the bottom of an upright window. Before them the strip has room beside the hull. */
const WIDE_PANELS: readonly PanelName[] = ['fuel', 'boost', 'dodge', 'cargo'];
const noSkip = () => {};

/**
 * One line of keys at the first system and the first flight of a run. It leaves once every named key was used,
 * or after a few seconds. The title and the ending unmount it, so each run starts afresh.
 */
export function KeyStrip() {
  const { mode, paused, tutorial, choosingLane } = useStore();
  const device = useDevice(noSkip);
  const shown = useRef(new Set<StripMode>());
  const active = useSignal<StripMode | null>(null);
  const current = mode.value;

  useEffect(() => {
    if (!isStripMode(current) || shown.current.has(current)) return;
    shown.current.add(current);
    active.value = current;
    const unused = new Set<Control>(KEY_STRIP[current].map((k) => k.control));
    let left = TUNING.showSeconds;
    // A stop names the key itself. A lane menu or the pause screen lies over the flight.
    const isFlying = () =>
      !paused.peek() && !tutorial?.stop.peek() && !document.querySelector('.ui-screen');
    const use = (matches: (by: (typeof USED_BY)[Control], control: Control) => boolean) => {
      if (!isFlying()) return;
      for (const control of unused) if (matches(USED_BY[control], control)) unused.delete(control);
      if (unused.size === 0) active.value = null;
    };
    const key = (e: KeyboardEvent) => use((by) => by.codes?.includes(e.code) === true);
    const down = (e: PointerEvent) => use((by) => by.button === e.button);
    const move = () => use((_, control) => control === 'flightSteer');
    const tick = () => {
      // The lesson card names the keys itself.
      if (tutorial?.prompt.peek()) active.value = null;
      if (!isFlying()) return;
      left -= TUNING.pollMs / 1000;
      if (left <= 0) active.value = null;
      for (const pad of navigator.getGamepads?.() ?? []) {
        if (!pad) continue;
        const isTilted = pad.axes.slice(0, 2).some((a) => Math.abs(a) > TUNING.stickMoved);
        use((by) =>
          Boolean(by.pads?.some((b) => pad.buttons[b]?.pressed) || (by.hasStick && isTilted)),
        );
      }
    };
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move);
    const timer = setInterval(tick, TUNING.pollMs);
    return () => {
      active.value = null;
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move);
      clearInterval(timer);
    };
  }, [current, active, paused, tutorial]);

  if (!isStripMode(current)) return null;
  const items = KEY_STRIP[current].flatMap(({ control, before, after }) => {
    const names = CONTROL_KEYS[control][device].slice(0, TUNING.names[control]);
    return names.length > 0 ? [{ control, before, after, names }] : [];
  });
  const isOn = active.value === current && !choosingLane?.value && !tutorial?.stop.value;
  const shownPanels = tutorial?.shown.value;
  const isBeside = shownPanels && !WIDE_PANELS.some((name) => shownPanels.has(name));
  return (
    <p class={`key-strip ${isBeside ? 'is-beside' : ''} ${isOn ? 'is-on' : ''}`}>
      {items.map(({ control, before, after, names }) => (
        <span key={control}>
          {before && `${before} `}
          {names.map((name, i) => (
            <>
              {i > 0 && ' or '}
              <kbd>{name}</kbd>
            </>
          ))}{' '}
          {after}
        </span>
      ))}
    </p>
  );
}
