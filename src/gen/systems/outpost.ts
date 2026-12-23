import { stubOf } from './sunlike';
import type { ArchetypeDef } from './types';

/** Placeholder until item G2 (second pull request) replaces this file. The kiosk already works. */
export const outpost: ArchetypeDef = stubOf({
  id: 'outpost',
  palette: 'rose',
  tempK: 4400,
  station: { name: 'A★ Snack Kiosk', style: 'kiosk' },
});
