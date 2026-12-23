import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { checkSource } from './boundaries.mjs';

const root = process.argv[2] ?? join(import.meta.dirname, '..', 'src');
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
  .map((e) => join(e.parentPath, e.name))
  .sort();

const problems = files.flatMap((f) =>
  checkSource(relative(root, f).split(sep).join('/'), readFileSync(f, 'utf8')),
);
for (const p of problems) console.error(`${p.file}:${p.line}  ${p.message}`);
console.log(`boundaries: ${files.length} files, ${problems.length} problem(s)`);
process.exit(problems.length > 0 ? 1 : 0);
