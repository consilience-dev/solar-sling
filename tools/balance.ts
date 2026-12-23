/**
 * Plays whole runs with simulated players and writes out/balance/report.md and report.json.
 *
 *   npm run balance -- --runs 50 --profile good,average --difficulty main --length snack --seed0 1
 *
 * `--set run.start.snacks=6` (repeatable) tries a balance value without editing the contracts.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { fixtureContent } from '../src/app/content';
import { report } from '../src/bots/balance/report';
import { playRun } from '../src/bots/balance/run-player';
import type { RunTrace } from '../src/bots/balance/types';
import { type PlayerProfile, PROFILES } from '../src/bots/policies';
import { type BalanceConfig, DEFAULT_BALANCE, type RunConfig } from '../src/contracts';

interface Job {
  config: RunConfig;
  profile: string;
}

function withValues(changes: readonly string[]): BalanceConfig {
  const balance = structuredClone(DEFAULT_BALANCE);
  for (const change of changes) {
    const [path = '', value] = change.split('=');
    const keys = path.split('.');
    const last = keys.pop()!;
    // biome-ignore lint/suspicious/noExplicitAny: walks an arbitrary path given on the command line
    const holder = keys.reduce((at: any, key) => at?.[key], balance);
    if (typeof holder?.[last] !== 'number' || !Number.isFinite(Number(value)))
      throw new Error(`--set ${change}: not a number in the balance config`);
    holder[last] = Number(value);
  }
  return balance;
}

const profiles: Record<string, PlayerProfile> = PROFILES;

const { values: options } = parseArgs({
  options: {
    runs: { type: 'string', default: '40' },
    profile: { type: 'string', default: Object.keys(PROFILES).join(',') },
    difficulty: { type: 'string', default: 'main' },
    length: { type: 'string', default: 'snack' },
    seed0: { type: 'string', default: '1' },
    out: { type: 'string', default: 'out/balance' },
    lead: { type: 'string', default: 'Infinity' },
    set: { type: 'string', multiple: true, default: [] },
  },
});
const balance = withValues(options.set);

if (isMainThread) await main();
else {
  parentPort!.on('message', ({ config, profile }: Job) => {
    const content = fixtureContent(balance);
    parentPort!.postMessage(
      playRun(config, profiles[profile]!, content, balance, Number(options.lead)),
    );
  });
}

async function main(): Promise<void> {
  const jobs: Job[] = [];
  for (const profile of options.profile.split(',')) {
    if (!profiles[profile]) throw new Error(`unknown profile ${profile}`);
    for (let i = 0; i < Number(options.runs); i++) {
      jobs.push({
        profile,
        config: {
          seed: Number(options.seed0) + i,
          difficulty: options.difficulty as RunConfig['difficulty'],
          length: options.length as RunConfig['length'],
          reason: 'hungry',
          daily: null,
        },
      });
    }
  }
  const traces: RunTrace[] = new Array(jobs.length);
  let next = 0;
  const work = Array.from(
    { length: Math.min(availableParallelism(), jobs.length) },
    () =>
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) });
        let mine = next++;
        worker.on('error', reject);
        worker.on('message', (trace: RunTrace) => {
          traces[mine] = trace;
          mine = next++;
          if (mine < jobs.length) worker.postMessage(jobs[mine]);
          else worker.terminate().then(() => resolve(), reject);
        });
        worker.postMessage(jobs[mine]);
      }),
  );
  await Promise.all(work);

  const tried = [...options.set, ...(options.lead === 'Infinity' ? [] : [`lead ${options.lead}`])];
  const changes = tried.map((t) => `, ${t}`).join('');
  const text = report(`Balance: ${options.length}, ${options.difficulty}${changes}`, traces);
  mkdirSync(options.out, { recursive: true });
  writeFileSync(`${options.out}/report.md`, text);
  writeFileSync(`${options.out}/report.json`, JSON.stringify(traces));
  console.log(text.split('## Averages')[0]);
}
