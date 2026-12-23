/** Measures a finished build and checks it against limits. Shared by check-dist and pack-artifact. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { findExternalUrls } from './dist-rules.mjs';

export const MIB = 1024 * 1024;
const TEXT = /\.(html|js|css|json|svg)$/;

/** `[{ name, path, bytes, gzip, text }]`, where `text` is set for text files only. */
export function readBuild(dir) {
  if (!existsSync(join(dir, 'index.html'))) throw new Error(`${dir}/index.html is missing`);
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => {
      const path = join(e.parentPath, e.name);
      const data = readFileSync(path);
      const name = relative(dir, path).split(sep).join('/');
      const isText = TEXT.test(name);
      return {
        name,
        path,
        bytes: data.length,
        gzip: isText ? gzipSync(data).length : data.length,
        text: isText ? data.toString('utf8') : undefined,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

const sum = (files, key) => files.reduce((total, f) => total + f[key], 0);
const mib = (bytes) => `${(bytes / MIB).toFixed(2)} MiB`;

/** Rows of `{ check, value, limit, ok }`. */
export function checkSizes(files, limits) {
  const largest = Math.max(...files.map((f) => f.bytes));
  const js = sum(
    files.filter((f) => f.name.endsWith('.js')),
    'gzip',
  );
  const row = (check, value, limit, show) => ({
    check,
    value: show(value),
    limit: show(limit),
    ok: value <= limit,
  });
  return [
    row('files', files.length, limits.files, String),
    row('largest file', largest, limits.fileBytes, mib),
    row('total size', sum(files, 'bytes'), limits.totalBytes, mib),
    row('JavaScript, gzipped', js, limits.jsGzipBytes, mib),
  ];
}

/** Things no published build may contain, as readable problems. */
export function findProblems(files) {
  const problems = [];
  for (const { name, text } of files) {
    if (name.endsWith('.map')) problems.push(`${name}: source map`);
    if (text === undefined) continue;
    for (const url of findExternalUrls(text)) problems.push(`${name}: external URL ${url}`);
    if (/[#@] sourceMappingURL=/.test(text)) problems.push(`${name}: points to a source map`);
    if (text.includes('smoke-gradient')) problems.push(`${name}: contains the shot files`);
    if (name.endsWith('.html')) {
      if (/\b(?:src|href)="\//.test(text)) {
        problems.push(`${name}: absolute path, the build must work from any folder`);
      }
      if (!text.startsWith('<!DOCTYPE html>')) problems.push(`${name}: must open with the doctype`);
      if (!/<title>[^<]+<\/title>\s*<meta name="claude:search" content="[^"]{1,600}"/.test(text)) {
        problems.push(`${name}: needs <title>, then <meta name="claude:search"> under 600 chars`);
      }
    }
  }
  return problems;
}

/** Prints the result and returns true when everything passes. */
export function report(title, rows, problems) {
  console.log(`\n${title}`);
  for (const { check, value, limit, ok } of rows) {
    console.log(
      `  ${ok ? 'ok  ' : 'FAIL'} ${check.padEnd(20)} ${value.padStart(10)}  limit ${limit}`,
    );
  }
  for (const p of problems) console.log(`  FAIL ${p}`);
  if (problems.length === 0) console.log('  ok   self-contained, relative paths, no builder tools');
  return problems.length === 0 && rows.every((r) => r.ok);
}
