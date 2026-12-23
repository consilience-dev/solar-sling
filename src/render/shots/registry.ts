import type { ShotDef } from './types';

/**
 * Shots register themselves, so adding one never touches this file. Put a `*.shot.ts` that
 * default-exports a ShotDef or an array of them anywhere under src/render/, or in src/app/shots/
 * when it needs UI or simulation code that render may not import.
 */
const modules = import.meta.glob<ShotDef | ShotDef[]>(
  ['/src/render/**/*.shot.ts', '/src/app/shots/**/*.shot.ts', '/src/app/shots/**/*.shot.tsx'],
  { eager: true, import: 'default' },
);

export function collectShots(
  found: Readonly<Record<string, ShotDef | ShotDef[] | undefined>>,
): Map<string, ShotDef> {
  const map = new Map<string, ShotDef>();
  for (const [path, value] of Object.entries(found)) {
    const defs = Array.isArray(value) ? value : [value];
    for (const def of defs) {
      if (!def?.id) throw new Error(`${path} must default-export a ShotDef or an array of them`);
      if (map.has(def.id)) throw new Error(`${path}: shot id '${def.id}' is already taken`);
      map.set(def.id, def);
    }
  }
  return map;
}

export const shots: ReadonlyMap<string, ShotDef> = collectShots(modules);
