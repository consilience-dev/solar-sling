import { type ReadonlySignal, useComputed } from '@preact/signals';
import { useStore } from '../context';
import type { FlightHud } from '../cruise-moves';

/**
 * One value derived from the HUD model. The app replaces the model every frame, but a component
 * re-renders only when its own derived value changes, and text and styles update without rendering.
 */
export function useHud<T>(select: (h: FlightHud) => T): ReadonlySignal<T> {
  const { hud } = useStore();
  return useComputed(() => select(hud.value));
}
