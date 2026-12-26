import { SHIP_RADIUS_CU } from '@/contracts/units';
import { createRace, RACE_TUNING } from '../modes/ring-race/index';
import type { Flight, FlightLeg, FlightTuning } from './types';

export { dodged, STEADY_FLIGHT, slingAt, slingSide, throwLength, throwOf } from '../flight/index';
export { lightAt, MIST, rockAt } from '../map/index';
export {
  clockOf,
  isOpen,
  parOf,
  pushTo,
  pushWay,
  RULES_VERSION,
  raceStars as flightStars,
  stepRace as stepFlight,
} from '../modes/ring-race/index';
export type { Flight } from './types';

/** The game's own size of a ship goes with it. */
export const FLIGHT_TUNING: Readonly<FlightTuning> = { ...RACE_TUNING, radius: SHIP_RADIUS_CU };

export function createFlight(
  leg: FlightLeg,
  entryW: number,
  tuning: FlightTuning = { ...FLIGHT_TUNING },
): Flight {
  return createRace(leg, entryW, tuning);
}
