import { fetchedMap, fetchMap, mapOf } from '@/pieces';
import type { crossing, momentum } from '@/sim';
import type { SystemChart } from '@/ui/race/approach';
import { chartOf } from './chart';

/** The star that the crossing's own page goes to. In a run the plan says which it is. */
const TUNING = { map: 'pair' };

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

export async function fetchNextStar(): Promise<NextStar> {
  await fetchMap(TUNING.map);
  const { name, seeds } = mapOf(TUNING.map)!;
  return nextStarOf(name, fetchedMap(TUNING.map)!.build(seeds?.[0] ?? 1, {}))!;
}
