import { fetchedMap, fetchMap, mapOf } from '@/pieces';
import { type crossing, map, type momentum } from '@/sim';
import type { SystemChart } from '@/ui/race/approach';
import { chartOf } from './chart';

/** The star that the crossing's own page goes to. In a run the plan says which it is. */
const TUNING = {
  map: 'lighthouse',
  /** Nearer to the line through the star's middle, it pulls in ships that nobody flies. The map's next version has it, cu. */
  ring: 650,
};

/** Where a map lets a ship arrive that comes out of a crossing, or null for one that is entered only at its start. */
export const arrivalOf = (leg: momentum.FlightLeg): crossing.ArrivalShell | null =>
  (leg as { arrival?: crossing.ArrivalShell }).arrival ?? null;

/** The next star as the pilot of a crossing meets it. */
export interface NextStar {
  shell: crossing.ArrivalShell;
  chart: SystemChart;
}

/** Null if its map gives no choice of where to arrive. */
export function nextStarOf(name: string, leg: momentum.FlightLeg): NextStar | null {
  const shell = arrivalOf(leg);
  return shell && { shell, chart: chartOf(name, leg, shell) };
}

/** The radius of the star that the ring stands round, cu. */
export function starBeside(
  { rocks }: momentum.FlightLeg,
  { middle: [x, y, z] }: crossing.ArrivalShell,
): number {
  const away = (rock: map.Rock) => {
    const [a, b, c] = map.rockAt(rock, 0, [0, 0, 0]);
    return Math.hypot(a - x, b - y, c - z);
  };
  return rocks.reduce((best, rock) => (away(rock) < away(best) ? rock : best)).radius;
}

export async function fetchNextStar(): Promise<NextStar> {
  await fetchMap(TUNING.map);
  const { name, seeds } = mapOf(TUNING.map)!;
  const leg = fetchedMap(TUNING.map)!.build(seeds?.[0] ?? 1, {});
  const { own, ...shell } = arrivalOf(leg)!;
  // The computer's own place stays where it is.
  const by = shell.radius / TUNING.ring;
  const wide = { ...shell, radius: TUNING.ring, own: { right: own.right * by, up: own.up * by } };
  return { shell: wide, chart: chartOf(name, leg, wide) };
}
