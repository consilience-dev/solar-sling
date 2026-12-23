import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts';
import { bucketOf, planJobs, type RunSummary, systemRequest } from './plan';
import { testMap } from './testing';

const map = testMap();
const run = (over: Partial<RunSummary>): RunSummary => ({
  phase: 'transit',
  nodeId: 0,
  targetNodeId: -1,
  w: 0.3,
  ...over,
});
/** Jobs as `node@bucket` or `leg:node`, in order. */
const plan = (over: Partial<RunSummary>) =>
  planJobs(map, run(over), DEFAULT_BALANCE).map((job) =>
    job.kind === 'leg'
      ? job.key
      : `${job.request.node.id}@${bucketOf(job.request.wIn, DEFAULT_BALANCE)}`,
  );

describe('planJobs', () => {
  it('starts a run with the home system, the first leg and the first choices', () => {
    // Par adds 0.3, so the ship leaves home at about 0.6.
    expect(plan({})).toEqual(['0@1', 'leg:0', '1@2', '2@2', '3@2']);
  });

  it('puts the chosen destination first on the map', () => {
    expect(plan({ phase: 'map', w: 0.6, targetNodeId: 3 })).toEqual(['leg:0', '3@2', '1@2', '2@2']);
  });

  it('covers the speeds a flight can end with, then looks one layer further', () => {
    expect(plan({ phase: 'cruise', w: 0.6, targetNodeId: 2 })).toEqual([
      '2@2',
      '2@3',
      '2@1',
      '1@2',
      '3@2',
      'leg:2',
      '4@3',
      '5@3',
      '6@3',
    ]);
  });

  it('ends at the finale', () => {
    const last = map.nodes.length - 1;
    expect(plan({ phase: 'finale', nodeId: last, w: 3 })).toEqual([`${last}@12`]);
    expect(plan({ phase: 'ended' })).toEqual([]);
  });

  it('stays inside the speeds the game allows', () => {
    const { minW, maxW } = DEFAULT_BALANCE.run;
    const buckets = (w: number) =>
      planJobs(map, run({ phase: 'cruise', targetNodeId: 1, w }), DEFAULT_BALANCE).flatMap((job) =>
        job.kind === 'system' ? [bucketOf(job.request.wIn, DEFAULT_BALANCE)] : [],
      );
    expect(Math.min(...buckets(minW))).toBe(0);
    expect(Math.max(...buckets(maxW))).toBe(bucketOf(maxW, DEFAULT_BALANCE));
  });

  it('asks for a new certificate when the lifeline rule changes a node', () => {
    const changed = structuredClone(map);
    const key = () => planJobs(changed, run({ phase: 'map', w: 0.6 }), DEFAULT_BALANCE)[1]!.key;
    const before = key();
    changed.nodes[1]!.archetype = 'pulsar';
    const after = key();
    expect(after).not.toBe(before);
    changed.nodes[1]!.boostFactor = 2.5;
    expect(key()).not.toBe(after);
  });
});

it('certifies the home system for the exact start speed', () => {
  expect(systemRequest(map, 0, 1, DEFAULT_BALANCE).wIn).toBe(DEFAULT_BALANCE.run.startW);
  expect(systemRequest(map, 1, 1, DEFAULT_BALANCE)).toMatchObject({
    wIn: 0.375,
    exitBearings: [-0.2, 0, 0.2],
  });
});

describe('systemRequest', () => {
  it('never asks for a proof at a speed above the limit', () => {
    const { maxW } = DEFAULT_BALANCE.run;
    const top = bucketOf(maxW, DEFAULT_BALANCE);
    const { wIn } = systemRequest(map, 2, top, DEFAULT_BALANCE);
    expect(wIn).toBe(maxW);
    expect(bucketOf(wIn, DEFAULT_BALANCE)).toBe(top);
  });
});
