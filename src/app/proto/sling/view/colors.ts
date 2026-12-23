import { Color, SRGBColorSpace } from 'three';
import type { Stage } from './picture';

/** The three stages of a hold, shared by the line, the arc, the readout and the ladder bar. */
export const STAGE_HEX: Record<Stage, string> = {
  white: '#f4fbff',
  gold: '#ffd447',
  red: '#ff4a4a',
};
const linear = (hex: string) => new Color().setStyle(hex, SRGBColorSpace);
export const STAGE_COLOR: Record<Stage, Color> = {
  white: linear(STAGE_HEX.white),
  gold: linear(STAGE_HEX.gold),
  red: linear(STAGE_HEX.red),
};
export const GATE_COLOR = linear('#ffe9b8');
export const RIM_COLOR = linear('#a9b8ff');
export const USED_COLOR = linear('#7f88b0');

/** Pickups and their arcs: fuel is a blue drop, boost a yellow orb. */
export const PICKUP_HEX = { fuel: '#4db8ff', boost: '#ffee4d' };
export const PICKUP_COLOR = {
  fuel: linear(PICKUP_HEX.fuel),
  boost: linear(PICKUP_HEX.boost),
};
/** Backing for marks that have to read on any sky. */
export const INK = linear('#0b0828');
