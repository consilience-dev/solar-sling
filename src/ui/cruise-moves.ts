import type { GameEvent, HudModel } from '@/contracts';

/**
 * Bridge to newer contracts: v3 adds dodge and flow, v7 adds medals, stars and a run without
 * hunger. These types accept data from every version, so the interface can merge in any
 * order. Once v7 is on main, use HudModel and GameEvent directly.
 */
export type FlightHud = HudModel & {
  flow?: boolean;
  dodgeReady?: number;
  /** The redline: the highest rapidity the ship can reach in this layer. Absent = only its own maximum. */
  limitW?: number;
  /** Stars earned in this run. */
  stars?: number;
  /** Medal earned so far in this system: 0 none, 1 bronze, 2 silver, 3 gold. */
  medalNow?: number;
  /** True when snacks are treats that heal the hull, not a clock. */
  hungerOff?: boolean;
};
export type FlightEvent =
  | Exclude<GameEvent, { type: 'ringPass' | 'demolish' }>
  | { type: 'ringPass'; destination: number; index: number; clean?: boolean }
  | { type: 'demolish'; hazard: number };
