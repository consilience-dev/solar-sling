/** Runs after every build: writes dist/sizes.json, what each piece of the game fetches when it is picked, gzipped. */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { loadsOf, sizesOf } from './sizes.mjs';

const ROOT = join(import.meta.dirname, '..');
const dist = join(ROOT, 'dist');
const manifestFile = join(dist, 'manifest.json');
/** All that the race loads when its page opens, before any pick. */
const PAGE = ['index.html', 'src/app/proto/main.ts'];

const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
const weigh = (file) => gzipSync(readFileSync(join(dist, file))).length;
const loads = loadsOf(readFileSync(join(ROOT, 'src/pieces/maps.ts'), 'utf8'));
const maps = sizesOf(manifest, PAGE, loads, weigh);
for (const [id, bytes] of Object.entries(maps))
  if (bytes === 0) throw new Error(`The map ${id} is part of the page and not fetched when picked`);
writeFileSync(join(dist, 'sizes.json'), JSON.stringify({ maps }));
// Nobody who plays needs the list of every source file.
rmSync(manifestFile);
console.log(
  `sizes: ${Object.entries(maps)
    .map(([id, bytes]) => `${id} ${(bytes / 1000).toFixed(1)} kB`)
    .join(', ')}`,
);
