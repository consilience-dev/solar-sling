/** The part of the difficulty table that makes a system: the page can change it and lay the same system out again. */
import { PI } from '@/core';
import { TUNING as RULES } from '../tuning';
import type { Place } from './layout';

const TUNING = {
  /** Drops in an arc that holds just `fuel`. */
  drops: 4,
};

export interface BoardKnobs {
  /** Half width of the gate, rad. */
  gateHalf: number;
  /** Fuel in the arc on the safe side. The arc on the fast side holds more, by the same share. 0 = no fuel. */
  fuel: number;
  /** Orbs in the arc on the fast side. */
  boost: number;
  /** Rocks in all. */
  rocks: number;
}

/** What the table says now for system `index`, for a ship that has crossed `rungs` rungs of the ladder. */
export function boardKnobs(index: number, rungs = 0): BoardKnobs {
  const { gate, systems } = RULES.board;
  const rowOf = (i: number) => systems[Math.min(i, systems.length - 1)]!;
  // Without the engine no fuel lies about, and boost takes its place in the order of new things.
  const fuel = RULES.pure ? 0 : rowOf(index).fuel;
  const { boost } = rowOf(RULES.pure ? index + 1 : index);
  const width = index === 0 ? gate.home : gate.after[Math.min(rungs, gate.after.length - 1)]!;
  return { fuel, boost, rocks: rowOf(index).rocks, gateHalf: (width * PI) / 360 };
}

function paid(
  places: ReadonlyArray<Pick<Place, 'role' | 'value'>>,
  { role, value }: Pick<Place, 'role' | 'value'>,
): number {
  if (role !== 'outer' && role !== 'inner') return value;
  return RULES.board.pays[role] / places.filter((p) => p.role === role).length;
}

/**
 * The places with what they pay and as much to pick up as the table says. Fuel lies at the shortest line everywhere:
 * it takes a long hold to sweep it up.
 */
export function dealt<P extends Pick<Place, 'arc' | 'role' | 'value'>>(
  places: P[],
  knobs: BoardKnobs,
): P[] {
  return places.map((before) => {
    const place = { ...before, value: paid(places, before) };
    const { arc } = place;
    if (!arc) return place;
    if (arc.kind === 'fuel') {
      const amount = knobs.fuel / TUNING.drops;
      return { ...place, arc: amount > 0 ? { ...arc, amount, tight: true } : undefined };
    }
    // The single orb on the safe side goes with the others.
    const count = arc.tight ? knobs.boost : Math.min(arc.count, knobs.boost);
    return { ...place, arc: count > 0 ? { ...arc, count } : undefined };
  });
}
