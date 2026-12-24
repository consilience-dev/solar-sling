import { crossing, type momentum } from '@/sim';
import type { SystemChart } from '@/ui/race/approach';

type Place = readonly [x: number, y: number, z: number];
const DEGREES = 180 / Math.PI;

/** A system as the ship's computer draws it for a pilot who comes in: flat, plain, and with what matters for the way. */
export function chartOf(
  name: string,
  { gates, destination, rocks, mist = [] }: momentum.FlightLeg,
  shell: crossing.ArrivalShell,
): SystemChart {
  const { middle, radius, course, up } = shell;
  const right = crossing.rightOf(shell);
  const along = (v: Place, axis: Place) => v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2];
  const spot = ({ x, y, z }: { x: number; y: number; z: number }) => {
    const from: Place = [x - middle[0], y - middle[1], z - middle[2]];
    return { x: along(from, right) / radius, y: along(from, up) / radius };
  };
  const round = (body: { x: number; y: number; z: number; radius: number }) => ({
    ...spot(body),
    radius: body.radius / radius,
  });
  // The shell stands round the star, which the map also has among its rocks.
  const isStar = (body: { x: number; y: number; z: number }) =>
    body.x === middle[0] && body.y === middle[1] && body.z === middle[2];
  const star = rocks.find(isStar);
  return {
    name,
    star: { x: 0, y: 0, radius: (star?.radius ?? 0) / radius },
    light: (gates.find(isStar)?.light?.at ?? 0) / radius,
    gate: round(destination),
    rocks: rocks.filter((rock) => rock !== star).map(round),
    roads: mist.flatMap(({ tube }) =>
      tube ? [{ line: tube.line.map(spot), radius: tube.radius / radius }] : [],
    ),
    discs: mist.flatMap(({ disc }) => {
      if (!disc) return [];
      // Seen askew, a round disc is an oval: narrow along its axis as that is seen, and never thinner than it is.
      const [x, y] = [along(disc.normal, right), along(disc.normal, up)];
      const short = Math.max(disc.half, disc.outer * Math.abs(along(disc.normal, course)));
      const turned = Math.atan2(-x, y) * DEGREES;
      return [{ ...spot(disc), long: disc.outer / radius, short: short / radius, turned }];
    }),
  };
}
