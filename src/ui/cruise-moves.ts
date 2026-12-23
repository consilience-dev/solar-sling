import type { GameEvent, HudModel } from '@/contracts';

/**
 * Bridge to contracts v3, which adds dodge and flow. These types accept data from both versions, so
 * the interface can merge in either order. Once v3 is on main, use HudModel and GameEvent directly.
 */
export type FlightHud = HudModel & { flow?: boolean; dodgeReady?: number };
export type FlightEvent =
  | Exclude<GameEvent, { type: 'ringPass' | 'demolish' }>
  | { type: 'ringPass'; destination: number; index: number; clean?: boolean }
  | { type: 'demolish'; hazard: number };
