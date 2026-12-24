import { mapOf } from './maps';
import type { MapFile } from './types';

const files = new Map<string, MapFile>();

/** The file of a map that is here already. */
export const fetchedMap = (id: string): MapFile | undefined => files.get(id);

/** Fetches a map's file the first time. It rejects when there is no such map, or when its file does not arrive. */
export async function fetchMap(id: string): Promise<MapFile> {
  const here = files.get(id);
  if (here) return here;
  const map = mapOf(id);
  if (!map) throw new Error(`No such map: ${id}`);
  const file = await map.load();
  files.set(id, file);
  return file;
}
