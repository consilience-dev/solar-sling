/**
 * Prepares every system and leg of whole 12-layer maps and reports time and outcome per archetype.
 *
 *   npx tsx src/app/worker/soak.ts [--part 0/4] <seed> [<seed> ...]
 *
 * About two minutes per map. `--part` takes every fourth node, so four processes share the work. Exits with an error when a stage has neither a valid certificate nor
 * its fallback.
 */
import { parseArgs } from 'node:util';
import { DEFAULT_BALANCE } from '@/contracts';
import { generateMap } from '@/gen/galaxy';
import { GenEngine } from './engine';
import { gameKit } from './kit';
import { bucketOf, legKey, systemKey, systemRequest } from './plan';
import type { GenReply, Job } from './protocol';

interface Row {
  ms: number[];
  attempts: number;
  fallbacks: number;
  unproven: number;
}

const rows = new Map<string, Row>();
let failures = 0;
let bytes = 0;

function record(reply: GenReply): void {
  bytes += JSON.stringify(reply).length;
  if (reply.type === 'error') {
    failures++;
    console.error(reply.key, reply.message);
  }
  if (reply.type !== 'system') return;
  const { spec, certificate, usedFallback } = reply;
  const row = rows.get(spec.archetype) ?? { ms: [], attempts: 0, fallbacks: 0, unproven: 0 };
  rows.set(spec.archetype, row);
  row.ms.push(reply.ms);
  row.attempts += reply.attempts;
  if (usedFallback) row.fallbacks++;
  if (!certificate.ok) row.unproven++;
  if (!certificate.ok && !usedFallback) failures++;
}

const { values, positionals } = parseArgs({
  options: { part: { type: 'string', default: '0/1' } },
  allowPositionals: true,
});
const [part, parts] = values.part.split('/').map(Number) as [number, number];
const seeds = positionals.map(Number);
for (const seed of seeds) {
  const map = generateMap(
    { seed, difficulty: 'main', length: 'full', reason: 'hungry', daily: null },
    DEFAULT_BALANCE,
  );
  const jobs = map.nodes.flatMap((node): Job[] => {
    if (node.id % parts !== part) return [];
    const bucket = bucketOf(map.parW[node.layer]!, DEFAULT_BALANCE);
    const request = systemRequest(map, node.id, bucket, DEFAULT_BALANCE);
    const system: Job = { kind: 'system', key: systemKey(node, bucket), request };
    if (request.exitBearings.length === 0) return [system];
    return [{ kind: 'leg', key: legKey(node.id), fromNode: node.id }, system];
  });
  const engine = new GenEngine(gameKit, record, () => performance.now());
  engine.receive({ type: 'init', run: 1, balance: DEFAULT_BALANCE });
  engine.receive({ type: 'prepare', map, jobs });
  engine.run(Number.POSITIVE_INFINITY);
}

console.log('archetype            count  median ms  worst ms  tries  fallback  unproven');
for (const [archetype, { ms, attempts, fallbacks, unproven }] of [...rows].sort()) {
  ms.sort((a, b) => a - b);
  const cells = [
    archetype.padEnd(20),
    String(ms.length).padStart(5),
    ms[Math.floor(ms.length / 2)]!.toFixed(0).padStart(10),
    ms.at(-1)!.toFixed(0).padStart(9),
    (attempts / ms.length).toFixed(1).padStart(6),
    String(fallbacks).padStart(9),
    String(unproven).padStart(9),
  ];
  console.log(cells.join(' '));
}
console.log(`${(bytes / 1024).toFixed(0)} KB, ${failures} failures`);
if (failures > 0) process.exitCode = 1;
