import { useLayoutEffect, useState } from 'preact/hooks';
import {
  codeName,
  controlNames,
  type Device,
  isPadCodeDown,
  isPadUsed,
  readPad,
} from '../bindings';
import { useStore } from '../context';
import type { Control } from './model';

export type { Device };

const TUNING = { pollMs: 80 };

const hasTouchOnly = () =>
  window.matchMedia?.('(hover: none) and (pointer: coarse)').matches === true;

/** The device the player touched last, and a listener for the skip control of each. */
export function useDevice(onSkip?: () => void): Device {
  const { controls } = useStore();
  const [device, setDevice] = useState<Device>(() => (hasTouchOnly() ? 'touch' : 'desk'));
  // Before the text is painted, so that the key it names works from the first moment.
  useLayoutEffect(() => {
    let wasSkip = true;
    const skipIf = (code: string) => {
      if (controls.bindings.peek().desk.common.skip.includes(code)) onSkip?.();
    };
    const key = (e: KeyboardEvent) => {
      setDevice('desk');
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) skipIf(e.code);
    };
    const pointer = (e: PointerEvent) => setDevice(e.pointerType === 'touch' ? 'touch' : 'desk');
    const mouse = (e: MouseEvent) => skipIf(`Mouse${e.button}`);
    const wheel = (e: WheelEvent) => skipIf(e.deltaY < 0 ? 'WheelUp' : 'WheelDown');
    const poll = () => {
      const pad = readPad();
      if (!pad) return;
      controls.padId.value = pad.id ?? '';
      if (isPadUsed(pad)) setDevice('pad');
      const { skip } = controls.bindings.peek().pad.common;
      const isSkip = skip.some((code) => isPadCodeDown(pad, code));
      // A button held since before the card appeared does not count.
      if (isSkip && !wasSkip) onSkip?.();
      wasSkip = isSkip;
    };
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', pointer, true);
    window.addEventListener('mousedown', mouse, true);
    window.addEventListener('wheel', wheel, { passive: true });
    const timer = setInterval(poll, TUNING.pollMs);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', pointer, true);
      window.removeEventListener('mousedown', mouse, true);
      window.removeEventListener('wheel', wheel);
      clearInterval(timer);
    };
  }, [onSkip, controls]);
  return device;
}

/** What the player's own keys, buttons and sticks are called on the device in use. */
export function useNames(device: Device) {
  const { controls, mode } = useStore();
  const bindings = controls.bindings.value;
  const options = controls.options.value;
  const names = controls.padNames.value;
  const scope = mode.value === 'cruise' ? 'cruise' : 'transit';
  const skip = device === 'touch' ? undefined : bindings[device].common.skip[0];
  return {
    of: (control: Control) => controlNames(control, device, bindings, options, names, scope),
    /** Empty for touch, which has the button itself. */
    skip: skip ? codeName(skip, names) : '',
  };
}
