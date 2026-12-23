import type { CruiseHazard, NebulaSpec } from '@/contracts/cruise';
import type { RegionId } from '@/contracts/galaxy';
import type { PaletteId } from '@/contracts/system';
import type { LandmarkKind } from './course';

export type RogueBody = Extract<CruiseHazard, { kind: 'rogue' }>['body'];
type NebulaKind = NebulaSpec['kind'];

export interface RegionCourse {
  /** Relative odds of each kind of place. */
  landmarks: Partial<Record<LandmarkKind, number>>;
  /** Share of a nebula's clouds that drag instead of burn. */
  darkShare: number;
  nebulae: Partial<Record<NebulaKind, number>>;
  /** Primary and accent, 08-art-bible §3. */
  palettes: [PaletteId, PaletteId];
  starDensity: number;
}

/** What the space on the way into each region holds. Basis: 06-galaxy-and-systems §1. */
export const REGION_COURSE: Record<RegionId, RegionCourse> = {
  localArm: {
    landmarks: { nebula: 2, asteroids: 3, rogue: 3, wreck: 2 },
    darkShare: 0.2,
    nebulae: { reflection: 3, planetary: 2, emission: 2 },
    palettes: ['indigo', 'teal'],
    starDensity: 0.25,
  },
  sagittariusArm: {
    landmarks: { nebula: 4, asteroids: 2, rogue: 2, wreck: 2 },
    darkShare: 0.2,
    nebulae: { emission: 5, reflection: 2, planetary: 1 },
    palettes: ['crimson', 'rose'],
    starDensity: 0.35,
  },
  scutumArm: {
    landmarks: { nebula: 4, asteroids: 3, rogue: 2, wreck: 2 },
    darkShare: 0.6,
    nebulae: { emission: 3, dark: 4, remnant: 1 },
    palettes: ['emerald', 'teal'],
    starDensity: 0.45,
  },
  normaArm: {
    landmarks: { nebula: 3, asteroids: 3, rogue: 2, wreck: 2, pulsar: 1 },
    darkShare: 0.6,
    nebulae: { dark: 4, emission: 2, remnant: 2 },
    palettes: ['violet', 'indigo'],
    starDensity: 0.55,
  },
  bulge: {
    landmarks: { nebula: 2, asteroids: 4, rogue: 2, wreck: 3, pulsar: 2 },
    darkShare: 0.3,
    nebulae: { remnant: 5, planetary: 3, reflection: 1 },
    palettes: ['amber', 'crimson'],
    starDensity: 0.75,
  },
  cmz: {
    landmarks: { nebula: 4, asteroids: 4, wreck: 2, pulsar: 3 },
    darkShare: 0.4,
    nebulae: { emission: 3, dark: 3, remnant: 3 },
    palettes: ['rose', 'amber'],
    starDensity: 0.9,
  },
  nuclearCluster: {
    landmarks: { nebula: 2, asteroids: 4, wreck: 2, pulsar: 4 },
    darkShare: 0.4,
    nebulae: { remnant: 3, dark: 3, emission: 2 },
    palettes: ['abyss', 'amber'],
    starDensity: 1,
  },
  sgrA: {
    landmarks: { nebula: 3, asteroids: 5, wreck: 3 },
    darkShare: 0.4,
    nebulae: { remnant: 3, dark: 3, emission: 1 },
    palettes: ['abyss', 'violet'],
    starDensity: 1,
  },
};
