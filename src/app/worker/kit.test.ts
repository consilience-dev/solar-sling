import { expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts';
import { generateMap } from '@/gen/galaxy';
import { GenEngine } from './engine';
import { gameKit } from './kit';
import { bucketOf, planJobs, systemRequest } from './plan';
import type { GenReply } from './protocol';

const map = generateMap(
  { seed: 1, difficulty: 'main', length: 'full', reason: 'hungry', daily: null },
  DEFAULT_BALANCE,
);
const start = { phase: 'transit', nodeId: 0, targetNodeId: -1, w: 0.3 } as const;
/** The first leg and one system, enough to see the real parts work together. `soak.ts` does whole maps. */
const jobs = planJobs(map, start, DEFAULT_BALANCE).slice(0, 2);

/** Everything the real kit makes for the start of a run, as text, in slices of `ms`. */
function prepare(ms: number): GenReply[] {
  const replies: GenReply[] = [];
  const engine = new GenEngine(
    gameKit,
    // Copied, because a worker can only send plain data.
    (reply) => replies.push(structuredClone(reply)),
    () => performance.now(),
  );
  engine.receive({ type: 'init', run: 1, balance: DEFAULT_BALANCE });
  engine.receive({ type: 'prepare', map, jobs });
  while (engine.isBusy) engine.run(ms);
  return replies.map((reply) => ({ ...reply, ms: 0 }));
}

it('makes the same certified systems and legs whatever the size of the slices', () => {
  const whole = prepare(Number.POSITIVE_INFINITY);
  expect(whole.map((r) => r.type)).toEqual(['system', 'progress', 'leg', 'progress']);
  expect(whole[0]).toMatchObject({ certificate: { ok: true }, usedFallback: false });
  expect(JSON.stringify(prepare(4))).toBe(JSON.stringify(whole));
}, 60_000);

it('has a hand-checked layout for every node', () => {
  for (const node of map.nodes) {
    const bucket = bucketOf(map.parW[node.layer]!, DEFAULT_BALANCE);
    const request = systemRequest(map, node.id, bucket, DEFAULT_BALANCE);
    expect(gameKit.fallback(request, DEFAULT_BALANCE)).toMatchObject({
      nodeId: node.id,
      archetype: node.archetype,
      exitBearings: request.exitBearings,
    });
  }
});
