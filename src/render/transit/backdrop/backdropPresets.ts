import type { BackdropSpec, PaletteId, RegionId } from '@/contracts';
import type { Rng } from '@/contracts/core-api';

interface Look {
  palette: PaletteId;
  accent: PaletteId;
  nebula: [number, number];
  stars: [number, number];
  features: BackdropSpec['features'];
}

/** Art bible §3 region mapping. For shots and look development only: the generator has its own. */
const REGION_LOOKS: Record<RegionId, Look> = {
  localArm: {
    palette: 'indigo',
    accent: 'teal',
    nebula: [0.45, 0.6],
    stars: [0.25, 0.35],
    features: ['distantCluster'],
  },
  sagittariusArm: {
    palette: 'crimson',
    accent: 'rose',
    nebula: [0.55, 0.75],
    stars: [0.3, 0.42],
    features: ['dustLane'],
  },
  scutumArm: {
    palette: 'emerald',
    accent: 'teal',
    nebula: [0.55, 0.7],
    stars: [0.35, 0.45],
    features: ['remnantWisps'],
  },
  normaArm: {
    palette: 'violet',
    accent: 'indigo',
    nebula: [0.55, 0.75],
    stars: [0.42, 0.52],
    features: ['galaxyBand'],
  },
  bulge: {
    palette: 'amber',
    accent: 'crimson',
    nebula: [0.45, 0.65],
    stars: [0.6, 0.75],
    features: ['dustLane', 'coreGlow'],
  },
  cmz: {
    palette: 'rose',
    accent: 'amber',
    nebula: [0.65, 0.85],
    stars: [0.65, 0.8],
    features: ['dustLane'],
  },
  nuclearCluster: {
    palette: 'abyss',
    accent: 'amber',
    nebula: [0.4, 0.55],
    stars: [0.9, 1],
    features: ['coreGlow'],
  },
  sgrA: {
    palette: 'abyss',
    accent: 'violet',
    nebula: [0.5, 0.65],
    stars: [0.8, 0.95],
    features: ['coreGlow', 'remnantWisps'],
  },
};

/** Share of backdrops that show each of their region's features. */
const FEATURE_CHANCE = 0.6;

export function backdropForRegion(region: RegionId, rng: Rng): BackdropSpec {
  const look = REGION_LOOKS[region];
  return {
    palette: look.palette,
    accent: look.accent,
    seed: rng.u32(),
    nebulaDensity: rng.range(...look.nebula),
    starDensity: rng.range(...look.stars),
    features: look.features.filter(() => rng.chance(FEATURE_CHANCE)),
  };
}
