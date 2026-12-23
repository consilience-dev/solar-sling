import type { ShotDef } from './types';

/**
 * Shots register themselves, so adding one never touches this file. Put a `*.shot.ts` that
 * default-exports a ShotDef or an array of them anywhere under src/render/, or in src/app/shots/
 * when it needs UI or simulation code that render may not import.
 */
const modules = import.meta.glob<unknown>(
  ['/src/render/**/*.shot.ts', '/src/app/shots/**/*.shot.ts', '/src/app/shots/**/*.shot.tsx'],
  { import: 'default' },
);

/** A shot file that cannot be used. The runner fails it by name and still renders the others. */
export interface ShotProblem {
  file: string;
  message: string;
}

const isShotDef = (v: unknown): v is ShotDef =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as ShotDef).id === 'string' &&
  (v as ShotDef).id !== '' &&
  typeof (v as ShotDef).setup === 'function';

export function collectShots(found: Readonly<Record<string, unknown>>): {
  shots: Map<string, ShotDef>;
  problems: ShotProblem[];
} {
  const shots = new Map<string, ShotDef>();
  const owner = new Map<string, string>();
  const problems: ShotProblem[] = [];
  for (const [file, value] of Object.entries(found)) {
    const defs: unknown[] = Array.isArray(value) ? value : [value];
    if (defs.length === 0) problems.push({ file, message: 'exports an empty list of shots' });
    for (const def of defs) {
      if (!isShotDef(def)) {
        problems.push({ file, message: 'must default-export a ShotDef or an array of them' });
      } else if (shots.has(def.id)) {
        problems.push({ file, message: `shot id '${def.id}' is taken by ${owner.get(def.id)}` });
      } else {
        shots.set(def.id, def);
        owner.set(def.id, file);
      }
    }
  }
  return { shots, problems };
}

/** Loads each file on its own, so one that throws while loading is reported by name. */
export async function loadShots(
  files: Readonly<Record<string, () => Promise<unknown>>> = modules,
): Promise<ReturnType<typeof collectShots>> {
  const names = Object.keys(files);
  const loaded = await Promise.allSettled(names.map((file) => files[file]!()));
  const found: Record<string, unknown> = {};
  const failed: ShotProblem[] = [];
  loaded.forEach((result, i) => {
    const file = names[i]!;
    if (result.status === 'fulfilled') found[file] = result.value;
    else failed.push({ file, message: `threw while loading: ${String(result.reason)}` });
  });
  const { shots, problems } = collectShots(found);
  return { shots, problems: [...failed, ...problems] };
}
