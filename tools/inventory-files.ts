/** What the inventory of assets (`src/pieces/assets`) needs to know of the files: who claims which, and what each is made of. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { ASSETS, type Asset, PLUMBING } from '../src/pieces/assets/index';

const SRC = join(import.meta.dirname, '..', 'src');

/** Folders whose files are pictures, sound, screens or words. Of `app`, only what is drawn. */
const WATCHED = ['render/', 'audio/', 'ui/', 'content/'];
const DRAWN = /^app\/.*\.(css|glsl)$/;
const SHADER = /\.glsl$/;
const NOT_THE_GAME = /\.test\.tsx?$|\.shot\.ts$|\/shots\/|\.md$|\.html$/;

const all = readdirSync(SRC, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => relative(SRC, join(e.parentPath, e.name)).replaceAll('\\', '/'))
  .sort();
const texts = new Map<string, string>();
export function textOf(file: string): string {
  let text = texts.get(file);
  if (text === undefined) {
    text = readFileSync(join(SRC, file), 'utf8');
    texts.set(file, text);
  }
  return text;
}

/** Files that have to belong to an asset or be named as plumbing. */
export const watched: readonly string[] = all.filter(
  (f) =>
    (WATCHED.some((w) => f.startsWith(w)) &&
      !f.startsWith('render/shots/') &&
      !NOT_THE_GAME.test(f)) ||
    DRAWN.test(f),
);

/** The files behind a claim: one file, or all in a folder. Empty if there is nothing there. */
export function filesOf(claim: string): string[] {
  if (claim.startsWith('../')) {
    const path = resolve(SRC, claim);
    return statSync(path, { throwIfNoEntry: false }) ? [claim] : [];
  }
  return claim.endsWith('/')
    ? all.filter((f) => f.startsWith(claim) && !NOT_THE_GAME.test(f))
    : all.filter((f) => f === claim);
}

/** The files that one brings in by a path of its own. */
function broughtIn(file: string): string[] {
  if (!/\.tsx?$/.test(file)) return [];
  return [...textOf(file).matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"?]+)/g)].flatMap(
    ([, path]) => {
      const target = relative(SRC, resolve(SRC, dirname(file), path!)).replaceAll('\\', '/');
      return [target, `${target}.ts`, `${target}.tsx`, `${target}/index.ts`].filter((f) =>
        all.includes(f),
      );
    },
  );
}

/** Everything that makes an asset: what it claims, and the shaders that those files bring in. */
export function madeOf(asset: Pick<Asset, 'files'>): string[] {
  const own = asset.files.flatMap(filesOf);
  return [...new Set([...own, ...own.flatMap((f) => broughtIn(f).filter((g) => SHADER.test(g)))])];
}

const claimed = new Set(ASSETS.flatMap(madeOf));
const plumbing = new Set(Object.keys(PLUMBING).flatMap(filesOf));
export const isClaimed = (file: string): boolean => claimed.has(file) || plumbing.has(file);

/** Colours written into the files of an asset. Those in a shader cannot be changed by data. */
export function coloursOf(asset: Asset): { data: number; shader: number } {
  let [data, shader] = [0, 0];
  for (const file of madeOf(asset)) {
    if (file.startsWith('../') || /^(sim|gen|pieces)\//.test(file)) continue;
    const text = textOf(file);
    if (SHADER.test(file)) {
      // Three numbers that are not all alike: a grey is a brightness, and a vector of noise is far above 1.
      for (const [, a, b, c] of text.matchAll(/vec3\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\s*\)/g)) {
        const rgb = [a, b, c].map(Number);
        if (Math.max(...rgb) <= 6 && Math.max(...rgb) > Math.min(...rgb)) shader++;
      }
    } else
      data += [...text.matchAll(/#[\da-f]{6}\b|#[\da-f]{3}\b|rgba?\(|new Color\([\d.]/gi)].length;
  }
  return { data, shader };
}

const sharedFiles = ASSETS.filter((a) => a.kind === 'shared').map(
  (a) => [a, new Set(madeOf(a))] as const,
);
const CHUNKS: Readonly<Record<string, string>> = {
  noise: 'render/shaders/noise.glsl',
  relativity: 'render/shaders/relativity.glsl',
  common: 'render/shaders/common.glsl',
  palette: 'render/shaders/palette.glsl',
};
/** The shared things that an asset is made of, straight or by one of its shaders. */
export function sharedBy(asset: Asset): Asset[] {
  const used = new Set<string>();
  for (const file of madeOf(asset)) {
    used.add(file);
    if (file.startsWith('../')) continue;
    for (const f of broughtIn(file)) used.add(f);
    for (const [, name] of textOf(file).matchAll(/#include\s+<([\w-]+)>/g))
      if (CHUNKS[name!]) used.add(CHUNKS[name!]!);
    if (/\.css$/.test(file) && textOf(file).includes('var(--')) used.add('ui/tokens.css');
  }
  return sharedFiles
    .filter(([a, own]) => a !== asset && [...used].some((f) => own.has(f)))
    .map(([a]) => a);
}
export const foldersIn = (folder: string): string[] =>
  readdirSync(join(SRC, folder), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
