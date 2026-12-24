import { fetchMap, MAPS } from './index';

/** For a test that builds courses without a page: all of them are here from the start. */
export async function fetchAllMaps(): Promise<void> {
  await Promise.all(MAPS.map(({ id }) => fetchMap(id)));
}
