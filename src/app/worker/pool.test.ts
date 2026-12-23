import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts';
import { GenEngine } from './engine';
import type { GenHost, StartHost } from './host';
import { planJobs, type RunSummary } from './plan';
import { poolHost } from './pool';
import type { GenReply, GenRequest } from './protocol';
import { fakeKit, testMap } from './testing';

const map = testMap();
const at = (over: Partial<RunSummary>) =>
  planJobs(
    map,
    { phase: 'transit', nodeId: 0, targetNodeId: -1, w: 0.3, ...over },
    DEFAULT_BALANCE,
  );
const systems = (jobs: { kind: string; key: string }[]) =>
  jobs.filter((job) => job.kind === 'system').map((job) => job.key);

/** A pool whose hosts are engines that only work when told to. One step takes 1 ms. */
function setup(size: number) {
  const engines: GenEngine[] = [];
  const lists: string[][] = [];
  const replies: GenReply[] = [];
  const disposed = vi.fn();
  const onFail = vi.fn();
  const fails: (() => void)[] = [];
  const start: StartHost = (onReply, fail): GenHost => {
    let clock = 0;
    const index = engines.length;
    engines.push(new GenEngine(fakeKit(10), onReply, () => clock++));
    fails.push(fail);
    return {
      kind: 'worker',
      send(message: GenRequest) {
        if (message.type === 'prepare') lists[index] = systems(message.jobs);
        engines[index]!.receive(structuredClone(message));
      },
      dispose: disposed,
    };
  };
  const pool = poolHost(start, size)((reply) => replies.push(reply), onFail);
  pool.send({ type: 'init', run: 1, balance: DEFAULT_BALANCE });
  const made = () => replies.flatMap((r) => (r.type === 'system' ? [r.key] : []));
  const drain = () => {
    while (engines.some((e) => e.isBusy)) for (const e of engines) e.run(5);
  };
  return { pool, engines, lists, replies, made, drain, disposed, onFail, fails };
}

describe('poolHost', () => {
  it('works on the most urgent systems side by side and makes each one once', () => {
    const { pool, lists, made, drain } = setup(2);
    const jobs = at({});
    pool.send({ type: 'prepare', map, jobs });
    expect(lists).toEqual(
      systems(jobs)
        .slice(0, 2)
        .map((key) => [key]),
    );
    drain();
    expect(made().sort()).toEqual(systems(jobs).sort());
  });

  it('gives what one host alone gives', () => {
    const results = [1, 3].map((size) => {
      const { pool, replies, drain } = setup(size);
      pool.send({ type: 'prepare', map, jobs: at({}) });
      drain();
      const done = replies.flatMap((r) => ('key' in r ? [{ ...r, ms: 0 }] : []));
      return done.sort((a, b) => a.key.localeCompare(b.key));
    });
    expect(results[1]).toEqual(results[0]);
  });

  it('leaves a host on what it has begun when the order changes, and drops what is not wanted', () => {
    const { pool, engines, lists } = setup(2);
    const [a, b, c, d] = at({}).filter((job) => job.kind === 'system');
    pool.send({ type: 'prepare', map, jobs: [a!, b!, c!] });
    engines[0]!.run(3);
    engines[1]!.run(3);
    pool.send({ type: 'prepare', map, jobs: [d!, b!, a!] });
    // The first host turns to the new system and keeps its own for later.
    expect(lists).toEqual([[d!.key, a!.key], [b!.key]]);
    pool.send({ type: 'prepare', map, jobs: [d!] });
    expect(lists).toEqual([[d!.key], []]);
    expect(engines[1]!.isBusy).toBe(false);
  });

  it('starts over with a new run and ignores what the old one still sends', () => {
    const { pool, engines, made, drain } = setup(2);
    const jobs = at({});
    pool.send({ type: 'prepare', map, jobs });
    drain();
    const before = made().length;
    pool.send({ type: 'init', run: 2, balance: DEFAULT_BALANCE });
    pool.send({ type: 'prepare', map, jobs });
    expect(engines.every((e) => e.isBusy)).toBe(true);
    drain();
    expect(made()).toHaveLength(2 * before);
  });

  it('goes on with the hosts that are left, and fails with the last one', () => {
    const { pool, lists, onFail, fails } = setup(3);
    const jobs = at({});
    const [a, b, c] = systems(jobs);
    pool.send({ type: 'prepare', map, jobs });
    expect(lists).toEqual([[a], [b], [c]]);
    fails[0]!();
    // The most urgent system goes to a host that is still there.
    expect(lists.slice(1).some((list) => list[0] === a)).toBe(true);
    fails[1]!();
    expect(lists[2]![0]).toBe(a);
    expect(onFail).not.toHaveBeenCalled();
    fails[2]!();
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('disposes of every host', () => {
    const { pool, disposed } = setup(3);
    pool.dispose();
    expect(disposed).toHaveBeenCalledTimes(3);
  });
});
