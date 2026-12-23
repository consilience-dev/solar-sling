import type { ShotDef } from './types';

/**
 * Shots register themselves by file name, so adding one never touches this file.
 * Put `<id>.shot.ts` with a default-exported ShotDef anywhere under src/render/, or in
 * src/app/shots/ when it needs UI or simulation code that render may not import.
 */
const modules = import.meta.glob<ShotDef>(
  ['../**/*.shot.ts', '../../app/shots/**/*.shot.ts', '../../app/shots/**/*.shot.tsx'],
  { eager: true, import: 'default' },
);

/** Keyed by file name. `runShot` checks that a shot's id matches, so one bad file fails alone. */
export const shots: ReadonlyMap<string, ShotDef> = new Map(
  Object.entries(modules).map(([path, def]) => [path.replace(/^.*\/|\.shot\.tsx?$/g, ''), def]),
);
