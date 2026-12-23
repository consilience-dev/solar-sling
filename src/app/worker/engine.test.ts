import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts';
import { GenEngine } from './engine';
import { legKey, systemKey, systemRequest } from './plan';
import type { GenReply, Job } from './protocol';
import { fakeKit, testMap } from './testing';

const map = testMap();
const system = (nodeId: number, bucket = 1): Job => ({
  kind: 'system',
  key: systemKey(map.nodes[nodeId]!, bucket),
  request: systemRequest(map, nodeId, bucket, DEFAULT_BALANCE),
});
const leg = (fromNode: number): Job => ({ kind: 'leg', key: legKey(map, fromNode), fromNode });

/** An engine whose clock moves one millisecond each time it is read. */
function setup(steps = 10) {
  const kit = fakeKit(steps);
  const replies: GenReply[] = [];
  let time = 0;
  const engine = new GenEngine(
    kit,
    (reply) => replies.push(reply),
    () => time++,
  );
  engine.receive({ type: 'init', run: 1, balance: DEFAULT_BALANCE });
  const prepare = (...jobs: Job[]) => engine.receive({ type: 'prepare', map, jobs });
  const drain = (ms = 5) => {
    for (let i = 0; engine.isBusy; i++) {
      if (i > 10_000) throw new Error('the engine never finished');
      engine.run(ms);
    }
  };
  const finished = () => replies.flatMap((r) => ('key' in r ? [r.key] : []));
  return { engine, kit, replies, prepare, drain, finished };
}

describe('GenEngine', () => {
  it('finishes jobs in the order given and reports what is left', () => {
    const { prepare, drain, finished, replies } = setup();
    prepare(system(2), leg(0), system(1));
    drain();
    expect(finished()).toEqual([system(2).key, leg(0).key, system(1).key]);
    expect(replies.at(-1)).toEqual({ type: 'progress', left: 0 });
  });

  it('gives the same systems whatever the size of the slices', () => {
    const results = [1, 3, 1000].map((ms) => {
      const { prepare, drain, replies } = setup(25);
      prepare(system(1), system(2), system(3));
      drain(ms);
      // The computing time is the one field that may differ.
      return JSON.stringify(replies.map((r) => ({ ...r, ms: 0 })));
    });
    expect(results[1]).toBe(results[0]);
    expect(results[2]).toBe(results[0]);
  });

  it('pauses within a job instead of overrunning its slice', () => {
    const { engine, kit, prepare } = setup(1000);
    prepare(system(1));
    engine.run(20);
    expect(kit.taken.get(1)).toBeGreaterThan(0);
    expect(kit.taken.get(1)).toBeLessThan(25);
  });

  it('turns to a more urgent job, then carries on where it was', () => {
    const { engine, kit, prepare, drain, finished } = setup(50);
    prepare(system(1));
    engine.run(20);
    prepare(system(2), system(1));
    drain();
    expect(finished()).toEqual([system(2).key, system(1).key]);
    expect(kit.taken.get(1)).toBe(50);
  });

  it('drops started work that is no longer wanted', () => {
    const { engine, kit, prepare, drain, finished } = setup(50);
    prepare(system(1), system(2));
    engine.run(20);
    const before = kit.taken.get(1);
    prepare(system(2));
    drain();
    expect(finished()).toEqual([system(2).key]);
    expect(kit.taken.get(1)).toBe(before);
    prepare(system(3));
    engine.receive({ type: 'cancel' });
    expect(engine.isBusy).toBe(false);
  });

  it('does not repeat a job that was asked for again before its reply was read', () => {
    const { prepare, drain, finished } = setup();
    prepare(system(1));
    drain();
    prepare(system(1), leg(0));
    drain();
    expect(finished()).toEqual([system(1).key, leg(0).key]);
  });

  it('starts from nothing on a new run', () => {
    const { engine, prepare, drain, replies } = setup();
    prepare(system(1));
    drain();
    engine.receive({ type: 'init', run: 2, balance: DEFAULT_BALANCE });
    prepare(system(1));
    drain();
    expect(replies.flatMap((r) => ('run' in r ? [r.run] : []))).toEqual([1, 2]);
  });

  it('reports a job that throws and goes on with the next', () => {
    const { kit, prepare, drain, replies } = setup();
    kit.leg = () => {
      throw new Error('no course');
    };
    prepare(leg(0), system(1));
    drain();
    expect(replies[0]).toMatchObject({
      type: 'error',
      key: leg(0).key,
      message: 'Error: no course',
    });
    expect(replies.some((r) => r.type === 'system')).toBe(true);
  });
});
