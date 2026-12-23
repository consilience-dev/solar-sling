import { signal } from '@preact/signals';

/**
 * Snacks the kiosk handed over for free on docking (07-economy §6, the house doggy bag), or 0. The app
 * sets it before it shows the shop. Without it the shop still notices a pantry filled past its brim.
 */
export const doggyBag = signal(0);
