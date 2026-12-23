import { ARCHETYPE_IDS, type ArchetypeId, REGION_IDS, type RegionId } from '@/contracts';
import { CONCEPT_CODEX } from './codex-concepts';
import { REGION_CODEX } from './codex-regions';
import { SYSTEM_CODEX } from './codex-systems';
import type { CodexEntry, ConceptKey } from './types';

/**
 * `sgrA` is both an archetype and a region, so region keys carry a prefix.
 * Archetype keys are the bare id.
 */
export const archetypeCodexKey = (id: ArchetypeId): string => id;
export const regionCodexKey = (id: RegionId): string => `region-${id}`;

export const CONCEPT_KEYS: readonly ConceptKey[] = [
  'slingshot',
  'relativity-aberration',
  'relativity-doppler',
  'relativity-time',
  'sgr-a-star',
  'the-diner',
];

/** Every entry in display order: concepts, regions from the rim inward, then systems. */
export const CODEX: readonly CodexEntry[] = [
  ...CONCEPT_KEYS.map((key) => ({ key, ...CONCEPT_CODEX[key] })),
  ...REGION_IDS.map((id) => ({ key: regionCodexKey(id), ...REGION_CODEX[id] })),
  ...ARCHETYPE_IDS.map((id) => ({ key: archetypeCodexKey(id), ...SYSTEM_CODEX[id] })),
];

const BY_KEY = new Map(CODEX.map((entry) => [entry.key, entry]));

/** Looks up an entry, e.g. by `SystemSpec.codexKey`. */
export function codexEntry(key: string): CodexEntry | undefined {
  return BY_KEY.get(key);
}
