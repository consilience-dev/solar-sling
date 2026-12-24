import { makeOneWay } from '../src/bots/routes/one-way';
import type { Track } from '../src/bots/routes/track';
import { makeLighthouse, makePair } from '../src/gen/momentum';

/** Every open map that a report can be made of, by its id. A new system is added here. */
export const TRACKS: Record<string, () => Track> = {
  lighthouse: makeLighthouse,
  pair: makePair,
  'one-way': makeOneWay,
};

export function trackOf(id: string): Track {
  const make = TRACKS[id];
  if (!make) throw new Error(`no open map '${id}'. There are: ${Object.keys(TRACKS).join(', ')}`);
  return make();
}
