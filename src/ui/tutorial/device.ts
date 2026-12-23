import { useEffect, useState } from 'preact/hooks';
import type { Control } from './model';

const TUNING = {
  pollMs: 80,
  stickMoved: 0.5,
};

/** Keyboard and mouse count as one, because most players use both at once. */
export type Device = 'desk' | 'pad' | 'touch';

/** Key or gesture names for each control. An empty list means the device has no such control. */
export const CONTROL_KEYS: Record<Control, Record<Device, readonly string[]>> = {
  anchor: { desk: ['Space', 'Left mouse'], pad: ['A'], touch: ['Finger down'] },
  reel: { desk: ['W in', 'S out', 'Wheel'], pad: ['Right stick'], touch: ['Drag up or down'] },
  steer: { desk: ['A D', '← →'], pad: ['Left stick'], touch: [] },
  flightSteer: { desk: ['Mouse', 'WASD'], pad: ['Left stick'], touch: ['Drag'] },
  boost: { desk: ['Shift', 'Right mouse'], pad: ['B', 'X', 'RT'], touch: [] },
  dodge: { desk: ['Space', 'Left mouse'], pad: ['A'], touch: ['Double-tap'] },
};

export const SKIP_KEY = { code: 'KeyT', label: { desk: 'T', pad: 'View', touch: '' } } as const;
/** The small button left of the centre: View, Share or Select. */
const PAD_SKIP = 8;

const hasTouchOnly = () =>
  window.matchMedia?.('(hover: none) and (pointer: coarse)').matches === true;

/** The device the player touched last, and a listener for the skip control of each. */
export function useDevice(onSkip: () => void): Device {
  const [device, setDevice] = useState<Device>(() => (hasTouchOnly() ? 'touch' : 'desk'));
  useEffect(() => {
    let wasSkip = true;
    const key = (e: KeyboardEvent) => {
      setDevice('desk');
      if (e.code === SKIP_KEY.code && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) onSkip();
    };
    const pointer = (e: PointerEvent) => setDevice(e.pointerType === 'touch' ? 'touch' : 'desk');
    const poll = () => {
      let isSkip = false;
      for (const pad of navigator.getGamepads?.() ?? []) {
        if (!pad) continue;
        const isUsed =
          pad.buttons.some((b) => b.pressed) ||
          pad.axes.some((a) => Math.abs(a) > TUNING.stickMoved);
        if (isUsed) setDevice('pad');
        isSkip ||= pad.buttons[PAD_SKIP]?.pressed === true;
      }
      // A button held since before the card appeared does not count.
      if (isSkip && !wasSkip) onSkip();
      wasSkip = isSkip;
    };
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', pointer, true);
    const timer = setInterval(poll, TUNING.pollMs);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', pointer, true);
      clearInterval(timer);
    };
  }, [onSkip]);
  return device;
}
