import type { SkillProfile } from '@/contracts/bots';
import type { LegSpec } from '@/contracts/cruise';
import type { ArchetypeId, GalaxyMap } from '@/contracts/galaxy';
import type { Resources, RunConfig, RunStatus } from '@/contracts/run';
import type { SystemSpec } from '@/contracts/system';

/** Where a run's map, systems and legs come from. The app's content source fits this shape. */
export interface RunContent {
  map(config: RunConfig): GalaxyMap;
  system(map: GalaxyMap, nodeId: number): SystemSpec;
  leg(map: GalaxyMap, fromNode: number): LegSpec;
}

/** One system and the leg after it. */
export interface StageTrace {
  layer: number;
  archetype: ArchetypeId;
  parIn: number;
  wIn: number;
  wOut: number;
  /** Par gain of this stage. */
  dwPar: number;
  tethers: number;
  damage: number;
  seconds: number;
  exitBearing: number;
  /** After the stage, before the leg. */
  after: Resources;
  transitRations: number;
  snacksFound: number;
  cruise: CruiseTrace | null;
}

export interface CruiseTrace {
  w: number;
  damage: number;
  seconds: number;
  rations: number;
  snacksFound: number;
  towed: boolean;
  after: Resources;
}

export interface RunTrace {
  seed: number;
  profile: string;
  status: RunStatus;
  /** Layer reached when the run ended. */
  layer: number;
  layers: number;
  /** Which part of the game ended the run. */
  endedIn: 'transit' | 'cruise' | 'finale' | 'tow';
  stages: StageTrace[];
  bought: string[];
  final: Resources;
  seconds: number;
}

export type Profiles = Record<string, SkillProfile>;
