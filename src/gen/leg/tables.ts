import type { CruiseHazard, NebulaSpec } from '@/contracts/cruise';
import type { RegionId } from '@/contracts/galaxy';
import type { PaletteId } from '@/contracts/system';

export type RogueBody = Extract<CruiseHazard, { kind: 'rogue' }>['body'];
type NebulaKind = NebulaSpec['kind'];

export interface RegionCourse {
  /** Relative odds of the ordinary hazards. */
  hazards: { dust: number; darkCloud: number; debris: number };
  bodies: Partial<Record<RogueBody, number>>;
  /** Odds of 0, 1 and 2 rogue bodies. */
  rogues: [number, number, number];
  /** Debris clusters once the tier allows them. */
  clusters: number;
  nebulae: Partial<Record<NebulaKind, number>>;
  /** Primary and accent, 08-art-bible §3. */
  palettes: [PaletteId, PaletteId];
  starDensity: number;
}

/** What the space on the way into each region holds. Basis: 06-galaxy-and-systems §1. */
export const REGION_COURSE: Record<RegionId, RegionCourse> = {
  localArm: {
    hazards: { dust: 3, darkCloud: 1, debris: 2 },
    bodies: { planet: 3, brownDwarf: 1 },
    rogues: [1, 2, 0],
    clusters: 1,
    nebulae: { reflection: 3, planetary: 2, emission: 2 },
    palettes: ['indigo', 'teal'],
    starDensity: 0.25,
  },
  sagittariusArm: {
    hazards: { dust: 5, darkCloud: 1, debris: 2 },
    bodies: { planet: 3, brownDwarf: 2 },
    rogues: [1, 3, 1],
    clusters: 1,
    nebulae: { emission: 5, reflection: 2, planetary: 1 },
    palettes: ['crimson', 'rose'],
    starDensity: 0.35,
  },
  scutumArm: {
    hazards: { dust: 3, darkCloud: 5, debris: 2 },
    bodies: { planet: 2, brownDwarf: 3, neutronStar: 1 },
    rogues: [1, 3, 2],
    clusters: 1,
    nebulae: { emission: 3, dark: 4, remnant: 1 },
    palettes: ['emerald', 'teal'],
    starDensity: 0.45,
  },
  normaArm: {
    hazards: { dust: 2, darkCloud: 5, debris: 3 },
    bodies: { planet: 1, brownDwarf: 2, neutronStar: 2 },
    rogues: [0, 3, 2],
    clusters: 1,
    nebulae: { dark: 4, emission: 2, remnant: 2 },
    palettes: ['violet', 'indigo'],
    starDensity: 0.55,
  },
  bulge: {
    hazards: { dust: 2, darkCloud: 1, debris: 5 },
    bodies: { planet: 1, brownDwarf: 2, neutronStar: 3 },
    rogues: [0, 2, 3],
    clusters: 1,
    nebulae: { remnant: 5, planetary: 3, reflection: 1 },
    palettes: ['amber', 'crimson'],
    starDensity: 0.75,
  },
  cmz: {
    hazards: { dust: 3, darkCloud: 3, debris: 4 },
    bodies: { brownDwarf: 1, neutronStar: 3 },
    rogues: [1, 3, 0],
    clusters: 2,
    nebulae: { emission: 3, dark: 3, remnant: 3 },
    palettes: ['rose', 'amber'],
    starDensity: 0.9,
  },
  nuclearCluster: {
    hazards: { dust: 3, darkCloud: 2, debris: 5 },
    bodies: { brownDwarf: 1, neutronStar: 4 },
    rogues: [1, 3, 0],
    clusters: 2,
    nebulae: { remnant: 3, dark: 3, emission: 2 },
    palettes: ['abyss', 'amber'],
    starDensity: 1,
  },
  sgrA: {
    hazards: { dust: 3, darkCloud: 2, debris: 5 },
    bodies: {},
    rogues: [1, 0, 0],
    clusters: 3,
    nebulae: { remnant: 3, dark: 3, emission: 1 },
    palettes: ['abyss', 'violet'],
    starDensity: 1,
  },
};

const CORE_REGIONS: readonly RegionId[] = ['cmz', 'nuclearCluster', 'sgrA'];
export const isCore = (region: RegionId): boolean => CORE_REGIONS.includes(region);
