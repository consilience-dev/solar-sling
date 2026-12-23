/**
 * Second half of `npm run build:artifact`: checks dist-artifact/ against the artifact host's limits
 * and writes out/artifact-files.json, the `files` list that the publish tool takes.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkSizes, findProblems, MIB, readBuild, report } from './dist-files.mjs';

const DIR = 'dist-artifact';
const LIST = 'out/artifact-files.json';
const LIMITS = {
  files: 40,
  fileBytes: 12 * MIB,
  totalBytes: 12 * MIB,
  jsGzipBytes: 1.6e6,
};

const files = readBuild(DIR);
if (!report(DIR, checkSizes(files, LIMITS), findProblems(files))) process.exit(1);
mkdirSync('out', { recursive: true });
writeFileSync(
  LIST,
  `${JSON.stringify(
    files.map((f) => ({ as: f.name, path: resolve(f.path) })),
    null,
    2,
  )}\n`,
);
console.log(`  ready to publish: ${LIST}`);
