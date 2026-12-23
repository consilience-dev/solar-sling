import { Color, SRGBColorSpace } from 'three';
import type { PaletteId } from '@/contracts';
import { GAME_COLORS, PALETTES } from '../../core/palettes';

/** The second palette of the region each palette leads (art bible section 3). `teal` leads none. */
const ACCENT: Record<PaletteId, PaletteId> = {
  indigo: 'teal',
  crimson: 'rose',
  emerald: 'teal',
  violet: 'indigo',
  amber: 'crimson',
  rose: 'amber',
  abyss: 'amber',
  teal: 'violet',
};

const hex = (value: string) => new Color().setStyle(value, SRGBColorSpace);

/** Colours for planets, rock and hulls, which every region has: hot, green, cold and metal. */
const COMMON = ['#6b2430', '#cf5a3c', '#ffb04a', '#3c9a58', '#1f4a9c', '#4aa3e8', '#9a9ad0'].map(
  hex,
);

/** The first WORLD_COLORS entries paint the world. Overlay marks may use all of them. */
export const PIXEL_COLORS = 32;
export const WORLD_COLORS = 22;

const PRIMARY_STEPS = 9;
const ACCENT_STOPS = [1.5, 2, 2.6, 3.2, 4];

function ramp(stops: readonly Color[], at: number): Color {
  const i = Math.min(stops.length - 2, Math.floor(at));
  const mix = (a: Color, b: Color, t: number) => {
    // Between display values, so the steps look even.
    const [x, y] = [a.clone().convertLinearToSRGB(), b.clone().convertLinearToSRGB()];
    return x.lerp(y, t).convertSRGBToLinear();
  };
  return mix(stops[i]!, stops[i + 1]!, at - i);
}

/** 32 linear colours: 22 for the world, with white last, then the ten coloured gameplay marks. */
export function pixelPalette(region: PaletteId): Color[] {
  const primary = Array.from({ length: PRIMARY_STEPS }, (_, i) =>
    ramp(PALETTES[region], (4 * i) / (PRIMARY_STEPS - 1)),
  );
  const accent = ACCENT_STOPS.map((at) => ramp(PALETTES[ACCENT[region]], at));
  const { tetherCore: white, ...marks } = GAME_COLORS;
  return [...primary, ...accent, ...COMMON, white, ...Object.values(marks)].map((c) => c.clone());
}

/** The region whose `deep` stop is closest to the lift colour, which is how views announce it. */
export function regionFromLift(lift: Color): PaletteId {
  let best: PaletteId = 'indigo';
  let distance = Number.POSITIVE_INFINITY;
  for (const [id, stops] of Object.entries(PALETTES)) {
    const deep = stops[0]!;
    const d = (deep.r - lift.r) ** 2 + (deep.g - lift.g) ** 2 + (deep.b - lift.b) ** 2;
    if (d < distance) [best, distance] = [id as PaletteId, d];
  }
  return best;
}
