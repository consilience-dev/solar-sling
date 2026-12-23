/** The named modifiers in `ShipStats.mods` (07-economy §4): what perks tell the two sims to do differently. */
import type { GameEvent } from '@/contracts/events';
import type { ShipStats } from '@/contracts/run';

export type ModKey =
  /** Transit: share of the swing's wind-up added by a perfect release. */
  | 'whip'
  /** Transit: wind-up per second at the shortest length, as the log of the shortening it is worth. */
  | 'cold'
  /** Transit: 1 when a quick catch by another ring links the pickup combo. */
  | 'chain'
  /** Transit: bounces per stage that cost nothing. */
  | 'ricochet'
  /** Transit: strength of stellar wind and flares as a push along the flight path. */
  | 'sail'
  /** Transit: share of the line that a boost on a tether pulls in. */
  | 'after'
  /** Transit: rapidity from passing through a ring without grabbing. */
  | 'surf'
  /** Cruise: pickup reach in flow, in pickup radii. */
  | 'tail'
  /** Cruise: dodges beyond the first before the cooldown counts. */
  | 'dodge2'
  /** Cruise: rapidity per smashed rock. */
  | 'wreck'
  /** Run: extra hull pips per meal. */
  | 'heal2';

export type Mods = Partial<Record<ModKey, number>>;

/** The value of a modifier, 0 when no owned perk sets it. */
export const mod = (stats: Pick<ShipStats, 'mods'>, key: ModKey): number => stats.mods?.[key] ?? 0;

/** A perk did its thing. Joins `GameEvent` in contracts v8 (CCR E2-1); until then the cast below hides it. */
export interface PerkEvent {
  type: 'perk';
  id: string;
}

/** Tells sound and visuals that a perk fired this tick. */
export function perkFired(s: { events: GameEvent[] }, id: string): void {
  const event: PerkEvent = { type: 'perk', id };
  s.events.push(event as unknown as GameEvent);
}
