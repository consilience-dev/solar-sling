import type { ArchetypeId, RegionId } from '@/contracts';

export interface CodexEntry {
  key: string;
  title: string;
  tagline: string;
  /** At most 110 words. */
  body: string;
  /** Real observed objects or missions. */
  realExamples: Array<{ name: string; note: string }>;
  howItPlays: string;
  /** Where the game departs from reality, or null when it does not. */
  licence: string | null;
}

/** Codex keys that are not archetypes or regions. */
export type ConceptKey =
  | 'relativity-aberration'
  | 'relativity-doppler'
  | 'relativity-time'
  | 'slingshot'
  | 'sgr-a-star'
  | 'the-diner';

export type BarkTrigger =
  | 'runStart'
  | 'firstTether'
  | 'perfectSling'
  | 'badSling'
  | 'damage'
  | 'heat'
  | 'lowSnacks'
  | 'lowFuel'
  | 'boost'
  | 'systemEnter'
  | 'systemExit'
  | 'cruiseStart'
  | 'speed090'
  | 'speed099'
  | 'ringStreak'
  | 'towed'
  | 'upgrade'
  | 'outpost'
  | 'finaleStart'
  | 'win'
  | 'starved'
  | 'destroyed'
  | 'swallowed';

export type Speaker = 'pilot' | 'navigator' | 'hungry';

export interface CrewLine {
  id: string;
  speaker: Speaker;
  trigger: BarkTrigger;
  /** Only spoken in this kind of system. */
  archetype?: ArchetypeId;
  /** Only spoken in this region. */
  region?: RegionId;
  /** At most 90 characters. */
  text: string;
}
