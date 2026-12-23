import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { KEY_STRIP } from '@/content';
import { CONTROL_PLACES, codesAt, isPadCodeDown, readPad } from '../bindings';
import { useStore } from '../context';
import { useDevice, useNames } from './device';
import type { Control, PanelName } from './model';

const TUNING = {
  /** Real seconds of flying after which the strip leaves, used or not. */
  showSeconds: 8,
  pollMs: 100,
  /** Names shown per control. The settings list has them all. */
  names: { anchor: 1, reel: 1, steer: 1, flightSteer: 2, boost: 1, dodge: 1 } as Record<
    Control,
    number
  >,
};

type StripMode = keyof typeof KEY_STRIP;
const isStripMode = (mode: string): mode is StripMode => mode in KEY_STRIP;
/** Counters that take up the bottom of an upright window. Before them the strip has room beside the hull. */
const WIDE_PANELS: readonly PanelName[] = ['fuel', 'boost', 'dodge', 'cargo'];

/**
 * One line of keys at the first system and the first flight of a run. It leaves once every named key was used,
 * or after a few seconds. The title and the ending unmount it, so each run starts afresh.
 */
export function KeyStrip() {
  const { mode, paused, tutorial, choosingLane, controls } = useStore();
  const names = useNames(useDevice());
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
    const use = (matches: (code: string) => boolean, by: 'desk' | 'pad' = 'desk') => {
      if (!isFlying()) return;
      const binds = controls.bindings.peek()[by];
      for (const control of unused)
        if (CONTROL_PLACES[control].some((at) => codesAt(binds, at).some(matches)))
          unused.delete(control);
      if (unused.size === 0) active.value = null;
    };
    const key = (e: KeyboardEvent) => use((code) => code === e.code);
    const down = (e: PointerEvent) => use((code) => code === `Mouse${e.button}`);
    const move = () => {
      if (!isFlying() || !controls.options.peek().mouseSteer) return;
      unused.delete('flightSteer');
      if (unused.size === 0) active.value = null;
    };
    const tick = () => {
      // The lesson card names the keys itself.
      if (tutorial?.prompt.peek()) active.value = null;
      if (!isFlying()) return;
      left -= TUNING.pollMs / 1000;
      if (left <= 0) active.value = null;
      const pad = readPad();
      if (pad) use((code) => isPadCodeDown(pad, code), 'pad');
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
  }, [current, active, paused, tutorial, controls]);

  if (!isStripMode(current)) return null;
  const items = KEY_STRIP[current].flatMap(({ control, before, after }) => {
    const keys = names.of(control).slice(0, TUNING.names[control]);
    return keys.length > 0 ? [{ control, before, after, keys }] : [];
  });
  const isOn = active.value === current && !choosingLane?.value && !tutorial?.stop.value;
  const shownPanels = tutorial?.shown.value;
  const isBeside = shownPanels && !WIDE_PANELS.some((name) => shownPanels.has(name));
  return (
    <p class={`key-strip ${isBeside ? 'is-beside' : ''} ${isOn ? 'is-on' : ''}`}>
      {items.map(({ control, before, after, keys }) => (
        <span key={control}>
          {before && `${before} `}
          {keys.map((name, i) => (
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
