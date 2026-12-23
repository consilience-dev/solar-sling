import { Color, SRGBColorSpace } from 'three';
import type { PaletteId, ResourceKind } from '@/contracts';

const hex = (value: string) => new Color().setStyle(value, SRGBColorSpace);
const stops = (...values: [string, string, string, string, string]) => values.map(hex);

/** Five stops each: deep, shadow, mid, bright, accent. Linear. Art bible section 3. */
export const PALETTES: Record<PaletteId, Color[]> = {
  crimson: stops('#12040f', '#4a0f2e', '#b3234f', '#ff6a5c', '#ffd08a'),
  indigo: stops('#06061a', '#1b1a5e', '#4a3fd1', '#8f8cff', '#ffc9a3'),
  emerald: stops('#03120f', '#0b4a3c', '#18a57a', '#6ff2c0', '#ffe6a8'),
  amber: stops('#120a03', '#5a3208', '#d9861b', '#ffc65c', '#9fd8ff'),
  violet: stops('#0c0518', '#3b1466', '#8a3fd6', '#d98cff', '#ffb38a'),
  teal: stops('#031018', '#0a3f5c', '#1596b8', '#6fe3f2', '#ff9fb8'),
  rose: stops('#14060f', '#5c1846', '#d4479a', '#ff9ccb', '#a8f0ff'),
  abyss: stops('#020207', '#0a0a1c', '#23234a', '#5a5a9c', '#ffcf6b'),
};

/** Reserved for gameplay marks on the overlay layer. Linear. */
export const GAME_COLORS = {
  anchor: hex('#6ff2ff'),
  tetherCore: hex('#ffffff'),
  gain: hex('#7dffb0'),
  loss: hex('#ff5a6e'),
  hazard: hex('#ff7a3c'),
  fuel: hex('#5cd6ff'),
  snacks: hex('#ff5a48'),
  scrap: hex('#c9d3e0'),
  exotic: hex('#b98aff'),
  boost: hex('#ffd84a'),
  hull: hex('#ff6b8a'),
} satisfies Record<ResourceKind, Color> & Record<string, Color>;
