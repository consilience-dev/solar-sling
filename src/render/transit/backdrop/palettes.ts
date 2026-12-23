import { Color, Vector3 } from 'three';
import type { PaletteId } from '@/contracts';

/** Art bible §3: deep, shadow, mid, bright, accent. */
export const BACKDROP_PALETTES: Readonly<
  Record<PaletteId, readonly [string, string, string, string, string]>
> = {
  crimson: ['#12040f', '#4a0f2e', '#b3234f', '#ff6a5c', '#ffd08a'],
  indigo: ['#06061a', '#1b1a5e', '#4a3fd1', '#8f8cff', '#ffc9a3'],
  emerald: ['#03120f', '#0b4a3c', '#18a57a', '#6ff2c0', '#ffe6a8'],
  amber: ['#120a03', '#5a3208', '#d9861b', '#ffc65c', '#9fd8ff'],
  violet: ['#0c0518', '#3b1466', '#8a3fd6', '#d98cff', '#ffb38a'],
  teal: ['#031018', '#0a3f5c', '#1596b8', '#6fe3f2', '#ff9fb8'],
  rose: ['#14060f', '#5c1846', '#d4479a', '#ff9ccb', '#a8f0ff'],
  abyss: ['#020207', '#0a0a1c', '#23234a', '#5a5a9c', '#ffcf6b'],
};

/** The five stops as linear-light vectors, ready for a `vec3[5]` uniform. */
export function linearStops(id: PaletteId): Vector3[] {
  return BACKDROP_PALETTES[id].map((hex) => {
    const c = new Color(hex);
    return new Vector3(c.r, c.g, c.b);
  });
}
