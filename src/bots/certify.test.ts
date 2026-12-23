import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BALANCE, type MapNode, type SystemSpec } from '@/contracts';
import { generateMap } from '@/gen/galaxy';
import { runConfig } from '@/gen/galaxy/fixtures';
import { generateSystem, homeSystem } from '@/gen/systems';
import { SAMPLE_CONTEXT, sampleNode } from '@/gen/systems/testing';
import { TRANSIT_FIXTURES } from '@/sim/transit';
import { BALANCE } from '@/sim/transit/test-kit';
import { certify, certifyNode, certifyNodeSteps, type SystemSource } from './certify';
import { beginnerNeed } from './solver';

/** Searches take seconds, more on a busy machine. */
vi.setConfig({ testTimeout: 60_000 });

const STATS = BALANCE.ship;
const medals = BALANCE.medals;
const sunlike = TRANSIT_FIXTURES.fxSunlike.spec;
const empty = TRANSIT_FIXTURES.fxEmpty.spec;
const QUICK = { budget: 1_000_000 };

describe('certify', () => {
  it('passes a rich system and shows a plan for each rule', () => {
    const c = certify(sunlike, 0.3, STATS, BALANCE, QUICK);
    expect(c.reasons).toEqual([]);
    expect(c.ok).toBe(true);
    expect(c.ace!.earned).toBeGreaterThanOrEqual(medals.gold * sunlike.dwPar);
    expect(c.simpleWorstDw).toBeGreaterThanOrEqual(beginnerNeed(BALANCE, STATS, sunlike.dwPar));
    expect(c.passThroughLanes).toContain(c.ace!.lane);
    expect(c.ticksSearched).toBeGreaterThan(0);
  });

  it('accepts an empty system only where no gain is expected', () => {
    const wanting = certify(empty, 0.3, STATS, BALANCE, QUICK);
    expect(wanting.ok).toBe(false);
    expect(wanting.ace!.earned).toBeLessThan(0.1);
    expect(wanting.reasons.join()).toContain('an ace must be offered');
    expect(certify({ ...empty, dwPar: 0 }, 0.3, STATS, BALANCE, QUICK).ok).toBe(true);
  });

  it('asks more of a node with a higher boost factor', () => {
    const { ace } = certify(sunlike, 0.3, STATS, BALANCE, QUICK);
    // Just more than the best plan can fill.
    const boostFactor = (1.01 * ace!.earned) / (medals.gold * sunlike.dwPar);
    expect(certify(sunlike, 0.3, STATS, BALANCE, { ...QUICK, boostFactor }).ok).toBe(false);
  });

  it('counts what a swing earns, also when the speed limit cuts it off', () => {
    const c = certify(sunlike, BALANCE.run.maxW, STATS, BALANCE, QUICK);
    expect(c.reasons).toEqual([]);
    expect(c.ace!.dw).toBeLessThanOrEqual(0);
    expect(c.ace!.earned).toBeGreaterThan(medals.gold * sunlike.dwPar);
  });

  it('only asks for a way to dock where the stage is won by docking', () => {
    const c = certify(TRANSIT_FIXTURES.fxDock.spec, 0.3, STATS, BALANCE, QUICK);
    expect(c.reasons).toEqual([]);
  });

  it('passes the home system, which every run starts in, with the numbers the game ships', () => {
    const home = homeSystem(sampleNode('sunlike', 1, 0), SAMPLE_CONTEXT);
    const { ship, run } = DEFAULT_BALANCE;
    expect(certify(home, run.startW, ship, DEFAULT_BALANCE).reasons).toEqual([]);
  });

  it('spends little on a layout without a simple plan, and changes nothing about a passing one', () => {
    const full = { budget: 3_000_000 };
    const fast = { ...full, failFast: true };
    const passing = [full, fast].map((o) => certify(sunlike, 0.3, STATS, BALANCE, o));
    expect(passing[1]).toEqual({ ...passing[0], ticksSearched: expect.any(Number) });
    expect(passing[1]!.ok).toBe(true);

    // Nobody can count on a gain when every press may be off by a second and a half.
    const shaky = { ...BALANCE, par: { ...BALANCE.par, simpleJitterMs: 1500 } };
    const [slow, quick] = [full, fast].map((o) => certify(sunlike, 0.3, STATS, shaky, o));
    expect(slow!.reasons.join()).toContain('no simple plan');
    expect(quick!.reasons).toEqual(slow!.reasons);
    expect(slow!.ticksSearched - quick!.ticksSearched).toBeGreaterThan(2_000_000);
  });

  it('finds a short simple plan also where many swings are allowed', () => {
    // Looking for five swings at once runs out of effort in this system, which has a plan of two.
    const generous = { ...DEFAULT_BALANCE, par: { ...DEFAULT_BALANCE.par, simpleMaxSwings: 5 } };
    const spec = generateSystem(sampleNode('sunlike', 25, 0.3), SAMPLE_CONTEXT);
    // Strong boosts leave little to the swings, so what is tested is the search and not the layout.
    const ship = { ...generous.ship, boostDw: 0.3 };
    const c = certify(spec, 1.32, ship, generous, QUICK);
    expect(c.reasons).toEqual([]);
    expect(c.simple!.slings.length).toBeLessThanOrEqual(2);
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

  it('takes a layout that only beginners cannot be promised anything in, before a fixed one', () => {
    // No timing is good enough when it may be off by two seconds.
    const shaky = { ...BALANCE, par: { ...BALANCE.par, simpleJitterMs: 2000 } };
    const r = certifyNode(node, { ...ctx, balance: shaky, maxAttempts: 3 }, source(1));
    expect(r).toMatchObject({ spec: sunlike, attempts: 3, usedFallback: false });
    expect(r.certificate).toMatchObject({ ok: false, failsBeginnersOnly: true });
    // It does not go on looking for long.
    expect(certifyNode(node, { ...ctx, balance: shaky }, source(1)).attempts).toBe(4);
    // A layout that is too poor for an ace is no such case.
    expect(certify(empty, 0.3, STATS, BALANCE, QUICK).failsBeginnersOnly).toBe(false);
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
