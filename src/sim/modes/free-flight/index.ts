import {
  giveDodge,
  SHIP_TUNING,
  type ShipEvent,
  type ShipInput,
  type ShipTuning,
  STEP_SECONDS,
} from '../../flight/index';
import {
  createVisitor,
  crossTargets,
  flyMap,
  MAP_TUNING,
  type MapEvent,
  type MapTuning,
  type Visitor,
  type WorldMap,
} from '../../map/index';

/** Free flight: any map, with no goal, nothing to lose and no end. */
export interface FreeFlight extends Visitor {
  /** What happened on the last step. */
  events: (ShipEvent | MapEvent)[];
}

export function createFreeFlight(
  map: WorldMap,
  tuning: ShipTuning & MapTuning = { ...SHIP_TUNING, ...MAP_TUNING },
): FreeFlight {
  return { ...createVisitor(map, tuning), events: [] };
}

/** As in any mode, a skim gives the charge of the dodge back, and so does a glide, once a surface. */
export function stepFreeFlight(s: FreeFlight, input: ShipInput, dt = STEP_SECONDS): void {
  s.events.length = 0;
  const tell = (event: ShipEvent | MapEvent) => {
    s.events.push(event);
    if (event.type === 'pass' && event.isBelly) giveDodge(s);
    if (event.type === 'glide' && s.glided[event.surface] === 0) {
      s.glided[event.surface] = 1;
      giveDodge(s);
    }
  };
  crossTargets(s, flyMap(s, input, tell, dt), tell);
}
