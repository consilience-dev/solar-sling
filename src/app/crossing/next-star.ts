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
    // The map's own `arrival`, written out so that it is known before the map is fetched. A test holds the two together.
    middle: [357, 130, 1440],
    // 1,200 cu before the star's surface.
    before: 1440,
    // At 160 cu/s the star pulls in nearly every ship that comes nearer than 450 cu and that nobody flies.
    radius: 650,
    course: [0, 0, 1],
    up: [0, 1, 0],
    // On the side of the road of gas and 380 cu out, where the gas carries the ship round the star.
    own: { right: -357 / 650, up: -0.2 },
  } satisfies crossing.ArrivalShell,
};

export const NEXT_SHELL: crossing.ArrivalShell = TUNING.shell;

export async function fetchNextStar(): Promise<SystemChart> {
  await fetchMap(TUNING.map);
  const leg = fetchedMap(TUNING.map)!.build(mapOf(TUNING.map)?.seeds?.[0] ?? 1, {});
  return chartOf(TUNING.name, leg, TUNING.shell);
}
