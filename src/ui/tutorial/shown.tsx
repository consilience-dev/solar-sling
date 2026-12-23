import type { ComponentChildren } from 'preact';
import { useStore } from '../context';
import type { PanelName } from './model';

/** False for a counter that a first run has not explained yet. */
export function useShown(name: PanelName): boolean {
  const shown = useStore().tutorial?.shown.value;
  return !shown || shown.has(name);
}

/** Draws a counter once it has been explained, or as soon as it has something urgent to say. */
export function Counter({
  name,
  isUrgent = false,
  children,
}: {
  name: PanelName;
  isUrgent?: boolean;
  children: ComponentChildren;
}) {
  const isShown = useShown(name);
  return (isShown || isUrgent) && children;
}
