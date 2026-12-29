// film-fit.mjs [DIR]: makes the built film page small enough to publish. Equal files are kept once, the largest packed.
// Which file stands for which is written into parts.json, where src/app/film/instead.ts reads it.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const TUNING = { packs: 12.5e6, shrinksTo: 0.75, shares: 1e4 };
const dir = process.argv[2] ?? 'dist-film';
const files = readdirSync(join(dir, 'engines'), { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !f.name.endsWith('.js'))
  .map((f) => join(f.parentPath, f.name))
  .sort();
const seen = new Map();
const instead = {};
const name = (f) => relative(dir, f).split(sep).join('/');
for (const f of files) {
  const size = statSync(f).size;
  if (size < TUNING.shares) continue;
  const data = readFileSync(f);
  const key = createHash('sha256').update(data).digest('hex');
  if (seen.has(key)) {
    instead[name(f)] = seen.get(key);
    rmSync(f);
    continue;
  }
  seen.set(key, name(f));
  if (size < TUNING.packs) continue;
  const packed = gzipSync(data, { level: 9 });
  if (packed.length > size * TUNING.shrinksTo) continue;
  const other = f.replace(/\.[^.]+$/, '.gz.bin');
  writeFileSync(other, packed);
  rmSync(f);
  instead[name(f)] = name(other);
}
const parts = JSON.parse(readFileSync(join(dir, 'parts.json'), 'utf8'));
writeFileSync(join(dir, 'parts.json'), JSON.stringify({ ...parts, instead }));
console.log(instead);
