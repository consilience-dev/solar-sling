import { crossing, map, type momentum } from '@/sim';
import type { SystemChart } from '@/ui/race/approach';

type Point = Readonly<{ x: number; y: number; z: number }>;
type Place = readonly [x: number, y: number, z: number];
type Mist = NonNullable<momentum.FlightLeg['mist']>[number];

const DEGREES = 180 / Math.PI;
const TUNING = {
  /** Arrows along a road of gas are so far apart, shell radii. Gas that goes mostly toward the pilot gets none. */
  apart: 0.4,
  across: 0.45,
  /** What separates the sides of a star is how far the ship has to turn to the gate, by the flight lead's trials. */
  words: { away: 'short turn', toward: 'long turn' },
};

const dot = (a: Place, b: Place) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A system as the ship's computer draws it for a pilot who comes in: flat, plain, and with what matters for the way. */
export function chartOf(
  name: string,
  { gates, destination, rocks, lamps = [], mist = [] }: momentum.FlightLeg,
  shell: crossing.ArrivalShell,
): SystemChart {
  const { middle, radius, course, up } = shell;
  const right = crossing.rightOf(shell);
  const { apart, across, words } = TUNING;
  const from = ({ x, y, z }: Point): Place => [x - middle[0], y - middle[1], z - middle[2]];
  const spot = (at: Point) => ({
    x: dot(from(at), right) / radius,
    y: dot(from(at), up) / radius,
  });
  const round = (body: Point & { radius: number }) => ({
    ...spot(body),
    radius: body.radius / radius,
  });

  const flowsOf = (gas: Mist, line: readonly Point[]) =>
    line.slice(1).flatMap((b, i) => {
      const a = line[i]!;
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (apart * radius));
      return Array.from({ length: steps }, (_, j) => (j + 0.5) / steps).flatMap((t) => {
        const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        const flow = map.flowAt(gas, at, [0, 0, 0]);
        const [over, rise] = [dot(flow, right), dot(flow, up)];
        const seen = Math.hypot(over, rise);
        if (seen === 0 || seen < across * Math.sqrt(dot(flow, flow))) return [];
        return [{ ...spot(at), turn: Math.atan2(rise, over) * DEGREES }];
      });
    });

  // The stars are rocks too. They are drawn where they are as the ship arrives.
  const still = rocks.map((rock) => {
    const [x, y, z] = map.rockAt(rock, 0, [0, 0, 0]);
    return { x, y, z, radius: rock.radius };
  });
  const lights = new Map<number, number>();
  for (const { rock, light } of lamps) if (rock !== undefined) lights.set(rock, light.at);
  for (const { x, y, z, light } of gates) {
    const i = still.findIndex((rock) => rock.x === x && rock.y === y && rock.z === z);
    if (light && i >= 0 && !lights.has(i)) lights.set(i, light.at);
  }

  // A gate that lies more behind the star than beside it is as near from every side.
  const gate = round(destination);
  const aside = Math.hypot(gate.x, gate.y);
  // Words for the sides are for whoever can take any of them.
  const isAside = !shell.sides && aside * radius > Math.abs(dot(from(destination), course));
  const toGate = { x: gate.x / aside, y: gate.y / aside };
  return {
    name,
    stars: [...lights].map(([i, light]) => ({ ...round(still[i]!), light: light / radius })),
    gate,
    // The parts of a drawn-out star are no rocks of their own.
    rocks: still.filter((_, i) => !lights.has(i) && rocks[i]!.of === undefined).map(round),
    roads: mist.flatMap(({ tube }) =>
      tube ? [{ line: tube.line.map(spot), radius: tube.radius / radius }] : [],
    ),
    flows: mist.flatMap((gas) => (gas.tube ? flowsOf(gas, gas.tube.line) : [])),
    sides: isAside
      ? [
          { x: -toGate.x, y: -toGate.y, text: words.away },
          { ...toGate, text: words.toward },
        ]
      : [],
  };
}
