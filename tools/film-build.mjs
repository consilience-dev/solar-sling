/**
 * Builds the film page into dist-film/: npm run film:build -- JOINED [FILM]
 * JOINED is the folder of the joined film. It also leaves the page's code and film-put.mjs in JOINED/film/page/, where
 * `bash film.sh` puts the page together again after a change to the film, without the repository.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const [joined, film = join(joined ?? '', 'film')] = process.argv.slice(2);
if (!joined) throw new Error('Name the folder of the joined film');
const run = (command, ...list) => execFileSync(command, list, { cwd: root, stdio: 'inherit' });
const vite = (...more) =>
  run('npx', 'vite', 'build', '--config', 'vite.film.config.ts', '--logLevel', 'warn', ...more);
vite();
vite('--mode', 'outside');

const page = join(joined, 'film', 'page');
const code = join(page, 'code');
rmSync(code, { recursive: true, force: true });
mkdirSync(page, { recursive: true });
cpSync(join(root, 'dist-film'), code, { recursive: true });
cpSync(join(root, 'tools', 'film-put.mjs'), join(page, 'film-put.mjs'));
writeFileSync(
  join(page, 'film.sh'),
  `#!/bin/bash
# Puts the film page together after a change to film.json, mix.mp3, voice/, engines/ or stills/.
# bash film.sh [OUT] [FILM]: OUT is /tmp/film-page unless named, FILM the folder with film.json (../ unless named).
here=$(cd "$(dirname "$0")" && pwd)
exec node "$here/film-put.mjs" "$here/code" "$here/../.." "\${1:-/tmp/film-page}" "\${2:-$here/..}"
`,
);
run('node', 'tools/film-put.mjs', code, joined, 'dist-film', film);
run('node', 'tools/check-dist.mjs', 'dist-film', '250');
