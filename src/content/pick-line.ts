import type { ArchetypeId, RegionId, Rng } from '@/contracts';
import { CREW_LINES } from './crew-lines';
import type { BarkTrigger, CrewLine } from './types';

const TUNING = {
  /** A line is not repeated until this many others have been spoken. */
  noRepeat: 6,
  /** Chance of using a line written for this exact system or region when one is available. */
  specificChance: 0.7,
};

export const NO_REPEAT_WINDOW = TUNING.noRepeat;

export interface LineContext {
  archetype?: ArchetypeId;
  region?: RegionId;
  /** Ids of lines already spoken, oldest first. Only the newest `NO_REPEAT_WINDOW` matter. */
  recent?: readonly string[];
}

const BY_TRIGGER = new Map<BarkTrigger, CrewLine[]>();
for (const line of CREW_LINES) {
  const list = BY_TRIGGER.get(line.trigger);
  if (list) list.push(line);
  else BY_TRIGGER.set(line.trigger, [line]);
}

const fits = (line: CrewLine, ctx: LineContext): boolean =>
  (line.archetype === undefined || line.archetype === ctx.archetype) &&
  (line.region === undefined || line.region === ctx.region);

/**
 * Chooses a line for a trigger. Pure: the caller keeps the history, see `rememberLine`.
 * Use a cosmetic Rng stream, never the one that drives the simulation.
 */
export function pickLine(trigger: BarkTrigger, ctx: LineContext, rng: Rng): CrewLine {
  const recent = (ctx.recent ?? []).slice(-TUNING.noRepeat);
  const usable = (BY_TRIGGER.get(trigger) ?? []).filter(
    (line) => fits(line, ctx) && !recent.includes(line.id),
  );
  const specific = usable.filter((line) => line.archetype ?? line.region);
  const common = usable.filter((line) => !(line.archetype ?? line.region));
  const useSpecific = specific.length > 0 && rng.chance(TUNING.specificChance);
  return rng.pick(useSpecific ? specific : common);
}

/** Returns a new history with `id` added, trimmed to the no-repeat window. */
export function rememberLine(recent: readonly string[], id: string): string[] {
  return [...recent, id].slice(-TUNING.noRepeat);
}
