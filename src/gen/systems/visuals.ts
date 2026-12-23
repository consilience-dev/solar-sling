import type { Rng } from '@/contracts/core-api';
import type { RegionId } from '@/contracts/galaxy';
import type { BackdropSpec, PaletteId, PlanetVisual, StarVisual } from '@/contracts/system';
import { lerp } from '@/core';
import { type PlanetClass, type Range, TABLES } from './tables';

const TUNING = {
  coronaScale: {
    dwarf: [1.8, 2.4],
    giant: [1.3, 1.6],
    supergiant: [1.3, 1.6],
    whiteDwarf: [3, 4.5],
    brownDwarf: [1.1, 1.25],
    wolfRayet: [1.7, 2.3],
  } as Record<StarVisual['lumClass'], Range>,
  /** Cool stars are the active ones: activity at 2,400 K and at 7,000 K. */
  activity: { coolK: 2400, hotK: 7000, cool: 0.8, hot: 0.25, spread: 0.15 },
};

export function starVisual(
  rng: Rng,
  tempK: number,
  lumClass: StarVisual['lumClass'],
  activity?: number,
): StarVisual {
  const { coolK, hotK, cool, hot, spread } = TUNING.activity;
  const warmth = Math.min(1, Math.max(0, (tempK - coolK) / (hotK - coolK)));
  const usual = lerp(cool, hot, warmth) + rng.range(-spread, spread);
  return {
    type: 'star',
    tempK: Math.round(tempK),
    lumClass,
    activity: activity ?? usual,
    coronaScale: rng.range(...TUNING.coronaScale[lumClass]),
    seed: rng.u32(),
  };
}

export function planetVisual(rng: Rng, cls: PlanetClass): PlanetVisual {
  const { planet } = TABLES;
  const palette = rng.pick(TABLES.planetPalettes[cls]);
  const hasRings = rng.chance(planet.ringChance[cls] ?? 0);
  return {
    type: 'planet',
    class: cls,
    palette: [...palette],
    seed: rng.u32(),
    atmosphere: TABLES.atmosphere[cls],
    rings: hasRings
      ? {
          inner: rng.range(...planet.ringSpan.inner),
          outer: rng.range(...planet.ringSpan.outer),
          tint: palette[2],
        }
      : null,
    axisTilt: rng.range(...planet.axisTilt),
    cityLights: cls === 'terran' && rng.chance(planet.cityLightsChance),
  };
}

/** Backdrop in the region's colours. `main` overrides the primary palette. */
export function backdropFor(region: RegionId, rng: Rng, main?: PaletteId): BackdropSpec {
  const t = TABLES.backdrop;
  const r = t.regions[region];
  let palette = main ?? r.main;
  let accent = rng.chance(t.altAccentChance) ? r.alt : r.accent;
  if (!main && rng.chance(t.swapChance)) [palette, accent] = [accent, palette];
  if (accent === palette) accent = r.main === palette ? r.alt : r.main;
  const depth = TABLES.regionOrder.indexOf(region) / (TABLES.regionOrder.length - 1);
  const features = [...r.features];
  for (const extra of t.extras) {
    if (rng.chance(t.extraChance) && !features.includes(extra)) features.push(extra);
  }
  return {
    palette,
    accent,
    seed: rng.u32(),
    nebulaDensity: rng.range(...t.nebulaDensity),
    starDensity: lerp(...t.starDensity, depth),
    features,
  };
}
