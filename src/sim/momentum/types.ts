/** The names of the prototype, for whoever still uses them. New code imports the layers themselves. */
export type {
  Dir,
  DodgeFrame,
  FlightEngine,
  Point as FlightPickup,
  ShipInput as FlightInput,
} from '../flight/index';
export type {
  Bounds as FlightBounds,
  Disc as FlightDisc,
  Mist as FlightMist,
  Pull as FlightPull,
  Rock as FlightRock,
  Surface as FlightSurface,
  Swing as FlightSwing,
} from '../map/index';
export type {
  Race as Flight,
  RaceCourse as FlightLeg,
  RaceEvent as FlightEvent,
  RaceOutcome as FlightOutcome,
  RaceState as FlightState,
  RaceTuning as FlightTuning,
  Ring as FlightGate,
} from '../modes/ring-race/index';
