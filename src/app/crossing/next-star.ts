import { fetchedMap, fetchMap, mapOf } from '@/pieces';
import type { crossing } from '@/sim';
import type { SystemChart } from '@/ui/race/approach';
import { chartOf } from './chart';

/**
 * The system that a crossing ends in, until there is a second one to fly: the Lighthouse stands in for it. Then each
 * map brings its own shell.
 */
const TUNING = {
  map: 'lighthouse',
  name: 'The next star',
  shell: {
    // Seen from the start of the flight there, as in its map.
    middle: [720, 260, 2100],
    // 1,200 cu before the star's surface.
    before: 1440,
    radius: 400,
    course: [0, 0, 1],
    up: [0, 1, 0],
    // On the side of the road of gas, which this map has farther out than a mark can go.
    own: { right: -0.8, up: -0.3 },
  } satisfies crossing.ArrivalShell,
};

export const NEXT_SHELL: crossing.ArrivalShell = TUNING.shell;

export async function fetchNextStar(): Promise<SystemChart> {
  await fetchMap(TUNING.map);
  const leg = fetchedMap(TUNING.map)!.build(mapOf(TUNING.map)?.seeds?.[0] ?? 1, {});
  return chartOf(TUNING.name, leg, TUNING.shell);
}
