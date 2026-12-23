import { existsSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

const SHOT_FILE = /\.shot\.tsx?$/;
/** Must match the globs in src/render/shots/registry.ts. */
const FOLDERS = ['render', 'app/shots'];

/** Sorted ids of every shot under `src`. Throws when two files share an id. */
export function listShotIds(src) {
  const byId = new Map();
  for (const folder of FOLDERS) {
    const dir = join(src, folder);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      if (!SHOT_FILE.test(f)) continue;
      const id = basename(f).replace(SHOT_FILE, '');
      const path = `${folder}/${f}`;
      if (byId.has(id)) throw new Error(`duplicate shot id '${id}': ${byId.get(id)} and ${path}`);
      byId.set(id, path);
    }
  }
  return [...byId.keys()].sort();
}
