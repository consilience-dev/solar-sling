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

export const shots: ReadonlyMap<string, ShotDef> = new Map(
  Object.entries(modules).map(([path, def]) => {
    const name = path.replace(/^.*\/|\.shot\.tsx?$/g, '');
    if (def?.id !== name)
      throw new Error(`${path} must default-export a ShotDef with id '${name}'`);
    return [name, def];
  }),
);
