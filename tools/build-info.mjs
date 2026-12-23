/** What a build was made from. Uses the commit's date, so the same commit always builds the same files. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');

const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' }).trim();
  } catch {
    return ''; // built from a copy without git history
  }
};

export function buildInfo() {
  const units = readFileSync(join(ROOT, 'src/contracts/units.ts'), 'utf8');
  const contracts = /CONTRACTS_VERSION\s*=\s*(\d+)/.exec(units)?.[1];
  if (!contracts) throw new Error('no CONTRACTS_VERSION in src/contracts/units.ts');
  const commit = git('rev-parse', '--short=7', 'HEAD') || 'unknown';
  const hasEdits = git('status', '--porcelain', '--untracked-files=no') !== '';
  return {
    commit: hasEdits ? `${commit}+` : commit,
    date: git('show', '-s', '--format=%cs', 'HEAD') || 'undated',
    contracts: Number(contracts),
  };
}

export const formatBuildInfo = ({ commit, date, contracts }) =>
  `${date} · ${commit} · v${contracts}`;
