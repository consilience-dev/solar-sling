/** Runs after every build: dist/ must be self-contained and fit the artifact host's limits. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { findExternalUrls } from './dist-rules.mjs';

const MIB = 1024 * 1024;
const LIMITS = { files: 256, fileBytes: 32 * MIB, totalBytes: 64 * MIB };

/** The folder to check, `dist` unless another is named, as the prototype page's build does. */
const folder = process.argv[2] ?? 'dist';
/** The film holds whole sets and people. It goes up in several parts, so it may be larger, in MiB, and have more files. */
const most = Number(process.argv[3] ?? LIMITS.totalBytes / MIB);
const isInParts = process.argv[3] !== undefined;
const dist = join(import.meta.dirname, '..', folder);
if (!existsSync(dist)) throw new Error(`${folder}/ is missing, run the build first`);
const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => join(e.parentPath, e.name));

const problems = [];
let total = 0;
for (const f of files) {
  const name = relative(dist, f);
  const { size } = statSync(f);
  total += size;
  if (size > LIMITS.fileBytes) problems.push(`${name}: larger than 32 MiB`);
  if (/\.(html|js|css|json|svg)$/.test(name)) {
    const text = readFileSync(f, 'utf8');
    for (const url of findExternalUrls(text)) {
      // The film's other engines come finished from elsewhere: the host blocks such addresses, so it is only said.
      const isGiven = /^engines[\\/]/.test(name);
      // A link that a person may press fetches nothing.
      const isLink = url.startsWith('https://claude.ai/artifact/');
      if (isGiven || isLink) console.log(`Note: ${name} names ${url}`);
      else problems.push(`${name}: external URL ${url}`);
    }
    if (name.endsWith('.html') && /\b(?:src|href)="\//.test(text)) {
      problems.push(`${name}: absolute path, the build must work from any folder`);
    }
  }
}
if (!isInParts && files.length > LIMITS.files)
  problems.push(`${files.length} files, the limit is ${LIMITS.files}`);
if (total > most * MIB) problems.push(`${folder}/ is larger than ${most} MiB`);

for (const p of problems) console.error(p);
console.log(
  `${folder}: ${files.length} files, ${(total / MIB).toFixed(2)} MiB, ${problems.length} problem(s)`,
);
process.exit(problems.length > 0 ? 1 : 0);
