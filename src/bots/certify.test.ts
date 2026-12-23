import { describe, expect, it, vi } from 'vitest';
import type { MapNode, SystemSpec } from '@/contracts';
import { DEFAULT_BALANCE as BALANCE } from '@/contracts';
import { generateMap } from '@/gen/galaxy';
import { runConfig } from '@/gen/galaxy/fixtures';
import { TRANSIT_FIXTURES } from '@/sim/transit';
import { certify, certifyNode, certifyNodeSteps, type SystemSource } from './certify';

/** Searches take seconds, more on a busy machine. */
vi.setConfig({ testTimeout: 60_000 });

const STATS = BALANCE.ship;
const { par } = BALANCE;
const sunlike = TRANSIT_FIXTURES.fxSunlike.spec;
const empty = TRANSIT_FIXTURES.fxEmpty.spec;
const QUICK = { budget: 1_000_000 };

describe('certify', () => {
  it('passes a rich system and shows a plan for each rule', () => {
    const c = certify(sunlike, 0.3, STATS, BALANCE, QUICK);
    expect(c.reasons).toEqual([]);
    expect(c.ok).toBe(true);
    expect(c.ace!.dw).toBeGreaterThanOrEqual(par.aceFactor * sunlike.dwPar);
    expect(c.simpleWorstDw).toBeGreaterThanOrEqual(par.simpleFactor * sunlike.dwPar);
    expect(c.passThroughLanes).toContain(c.ace!.lane);
    expect(c.ticksSearched).toBeGreaterThan(0);
  });

  it('accepts an empty system only where no gain is expected', () => {
    const wanting = certify(empty, 0.3, STATS, BALANCE, QUICK);
    expect(wanting.ok).toBe(false);
    expect(wanting.ace!.dw).toBeCloseTo(0, 9);
    expect(wanting.reasons.join()).toContain('an ace must be offered');
    expect(certify({ ...empty, dwPar: 0 }, 0.3, STATS, BALANCE, QUICK).ok).toBe(true);
  });

  it('asks more of a node with a higher boost factor', () => {
    const { ok } = certify(sunlike, 0.3, STATS, BALANCE, { ...QUICK, boostFactor: 5 });
    expect(ok).toBe(false);
  });

  it('never asks for more than the speed limit leaves room for', () => {
    // 1.6 times par is 0.48 here, but there is only 0.2 left up to maxW.
    const wIn = BALANCE.run.maxW - 0.2;
    const c = certify(sunlike, wIn, STATS, BALANCE, QUICK);
    expect(c.ace!.dw).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(c.reasons.filter((r) => r.includes('an ace must be offered'))).toEqual([]);
    const atLimit = certify(empty, BALANCE.run.maxW, STATS, BALANCE, QUICK);
    expect(atLimit.reasons).toEqual([]);
  });

  it('only asks for a way to dock where the stage is won by docking', () => {
    const c = certify(TRANSIT_FIXTURES.fxDock.spec, 0.3, STATS, BALANCE, QUICK);
    expect(c.reasons).toEqual([]);
  });

  it('gives the same certificate every time', () => {
    const run = () => certify(sunlike, 0.3, STATS, BALANCE, QUICK);
    expect(run()).toEqual(run());
  });
});

describe('certifyNode', () => {
  const node: MapNode = { ...generateMap(runConfig(1), BALANCE).nodes[1]!, boostFactor: 1 };
  const ctx = {
    dwPar: 0.3,
    exitBearings: [0],
    balance: BALANCE,
    stats: STATS,
    wIn: 0.3,
    ...QUICK,
  };
  /** Layouts that fail until attempt `good`. */
  const source = (good: number, asked: number[] = []): SystemSource => ({
    generate: (_, { attempt }) => {
      asked.push(attempt);
      return attempt === good ? sunlike : empty;
    },
    fallback: (): SystemSpec => ({ ...sunlike, name: 'fixed' }),
  });

  it('tries further layouts until one passes', () => {
    const asked: number[] = [];
    const r = certifyNode(node, ctx, source(2, asked));
    expect(asked).toEqual([0, 1, 2]);
    expect(r).toMatchObject({ spec: sunlike, attempts: 3, usedFallback: false });
    expect(r.rejected).toHaveLength(2);
    expect(r.certificate.ok).toBe(true);
  });

  it('uses the fixed layout when none passes, with a certificate of its own', () => {
    const r = certifyNode(node, { ...ctx, budget: 50_000, maxAttempts: 4 }, source(-1));
    expect(r).toMatchObject({ attempts: 4, usedFallback: true });
    expect(r.spec.name).toBe('fixed');
    expect(r.rejected).toHaveLength(4);
    expect(r.certificate.ace!.dw).toBeGreaterThan(0);
  });

  it('starts the home system in the centre lane', () => {
    const r = certifyNode({ ...node, layer: 0 }, { ...ctx, maxAttempts: 1 }, source(0));
    expect(r.certificate.ace!.lane).toBe(1);
  });

  it('comes to the same result in slices', () => {
    const steps = certifyNodeSteps(node, ctx, source(1));
    let r = steps.next();
    while (!r.done) r = steps.next();
    expect(r.value).toEqual(certifyNode(node, ctx, source(1)));
  });
});
