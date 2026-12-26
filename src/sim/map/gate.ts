import type { Visitor, WorldMap } from './types';

/** The charge that opens the gate of a map. The charge of a ship has the same unit everywhere, so this is the gate's own. */
export const asksOf = ({ destination }: Readonly<Pick<WorldMap, 'destination'>>): number =>
  destination.asks ?? 1;

/** Whether the ship has gathered enough for the gate. More goes on counting, for the crossing after it. */
export const isGateOpen = (s: Readonly<Pick<Visitor, 'charge' | 'leg'>>): boolean =>
  s.charge >= asksOf(s.leg);
