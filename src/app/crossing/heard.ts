import type { CrossingSound } from '@/audio';
import type { crossing } from '@/sim';

/** What a crossing sounds like at this moment, or null once the ship has arrived. */
export const heardOf = (
  { topLevel }: Pick<crossing.Crossing, 'topLevel'>,
  { part, level }: Readonly<Pick<crossing.CrossingState, 'part' | 'level'>>,
): CrossingSound | null =>
  part === 'arrived' ? null : { part, speed: topLevel > 0 ? level / topLevel : 0 };
