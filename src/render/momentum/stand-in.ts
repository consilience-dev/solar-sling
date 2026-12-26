import type { CruiseHazard, CruiseState, LegSpec, ShipStats } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { cruise, momentum } from '@/sim';
import { giantsOf } from './giants';
import { landmarkOf, stationOf } from './landmark';
import { systemRocks } from './landmark-system';
import type { FlightPose } from './pose';

type FlightLeg = momentum.FlightLeg;
type FlightState = momentum.FlightState;

const SCENERY = cruise.fxFork;

/** The rocks of a course that have a picture of their own. Any other is a plain rock, which is gone once it is hit. */
export function drawnRocks(leg: FlightLeg): ReadonlySet<number> {
  const own = new Set([...giantsOf(leg).flatMap((g) => g.rocks), ...systemRocks(leg)]);
  const landmark = landmarkOf(leg);
  if (landmark) own.add(landmark.rock);
  const station = stationOf(leg);
  if (station) own.add(station.rock);
  return own;
}

/** Today's leg format, so that today's sky, nebulae and rocks can be drawn. */
export function legFor(leg: FlightLeg): LegSpec {
  const first = SCENERY.destinations[0]!;
  const { x, y } = leg.destination;
  const own = drawnRocks(leg);
  return {
    ...SCENERY,
    seed: leg.seed,
    length: leg.length,
    landmarks: [],
    hazards: leg.rocks.map(
      (r, i): CruiseHazard => ({
        kind: 'debris',
        damage: 1,
        ...r,
        ...(own.has(i) && { radius: 0 }),
      }),
    ),
    pickups: [],
    destinations: [{ ...first, x, y }],
  };
}

/** A state of the old flight that follows the new one, for the layers that read it. */
export class StandIn {
  readonly state: CruiseState;
  private readonly at: momentum.Dir = [0, 0, 0];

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

  /** Rocks may swing on repeating paths, which today's format does not know: their start moves instead. */
  private swing(leg: FlightLeg, t: number): void {
    leg.rocks.forEach((rock, i) => {
      if (!rock.swing) return;
      const [x, y, z] = momentum.rockAt(rock, t, this.at);
      const { vx, vy, vz } = rock;
      Object.assign(this.state.leg.hazards[i]!, { x: x - vx * t, y: y - vy * t, z: z - vz * t });
    });
  }

  follow(leg: FlightLeg, pose: FlightPose, curr: FlightState): CruiseState {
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
    this.swing(leg, pose.t);
    return s;
  }
}
