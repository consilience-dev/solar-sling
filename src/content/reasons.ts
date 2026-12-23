import type { ArchetypeId } from '@/contracts';

/**
 * The one reason to pick a stop, by kind of system (FB3, section 9). The map prints it large, and the galaxy
 * generator uses the same table to make sure that the stops on offer differ.
 */
export type Reason = 'fast' | 'safe' | 'rich';

const REASON_OF: Record<ArchetypeId, Reason> = {
  sunlike: 'safe',
  redDwarf: 'safe',
  brownDwarf: 'safe',
  redGiant: 'safe',
  outpost: 'safe',
  hotJupiter: 'fast',
  binary: 'fast',
  triple: 'fast',
  pulsar: 'fast',
  blackHole: 'fast',
  xrayBinary: 'fast',
  binaryBlackHole: 'fast',
  blueGiant: 'rich',
  whiteDwarf: 'rich',
  protoDisk: 'rich',
  supernovaRemnant: 'rich',
  cluster: 'rich',
  /** The end of every run. It is never offered beside another stop, so its reason is not shown. */
  sgrA: 'fast',
};
export const reasonOf = (archetype: ArchetypeId): Reason => REASON_OF[archetype];

export const REASON_NAMES: Record<Reason, string> = { fast: 'Fast', safe: 'Safe', rich: 'Rich' };
