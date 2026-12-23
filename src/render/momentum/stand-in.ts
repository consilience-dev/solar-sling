import type { CruiseHazard, CruiseState, LegSpec, ShipStats } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { cruise, type momentum } from '@/sim';
import type { FlightPose } from './pose';

type FlightLeg = momentum.FlightLeg;
type FlightState = momentum.FlightState;

const SCENERY = cruise.fxFork;

/** Today's leg format, so that today's sky, nebulae and rocks can be drawn. */
export function legFor(leg: FlightLeg): LegSpec {
  const first = SCENERY.destinations[0]!;
  const { x, y } = leg.destination;
  return {
    ...SCENERY,
    seed: leg.seed,
    length: leg.length,
    landmarks: [],
    hazards: leg.rocks.map((r): CruiseHazard => ({ kind: 'debris', damage: 1, ...r })),
    pickups: [],
    destinations: [{ ...first, x, y }],
  };
}

/** A state of the old flight that follows the new one, for the layers that read it. */
export class StandIn {
  readonly state: CruiseState;

  constructor(spec: LegSpec) {
    const { start } = DEFAULT_BALANCE.run;
    this.state = cruise.create(
      spec,
      { bearing: 0, w: 0, targetNode: spec.destinations[0]!.nodeId },
      { maxHull: 4, steerRateMul: 1 } as ShipStats,
      { ...start },
      DEFAULT_BALANCE,
    );
  }

  follow(pose: FlightPose, curr: FlightState): CruiseState {
    const { state: s } = this;
    s.x = pose.position.x;
    s.y = pose.position.y;
    s.z = -pose.position.z;
    // The stream between the stars runs along the leg, whichever way the ship moves in it.
    s.nx = 0;
    s.ny = 0;
    s.nz = 1;
    s.w = pose.w;
    s.t = pose.t;
    s.hazardFlag.set(curr.rockHit);
    return s;
  }
}
