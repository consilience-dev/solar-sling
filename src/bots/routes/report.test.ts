import { beforeAll, describe, expect, it } from 'vitest';
import { drawMap, writeReport, writeRuling } from './draw';
import { type Flown, nameOfSide } from './fly';
import { makeOneWay } from './one-way';
import { makeReport, type Report, twoClocks } from './report';
import { type Crew, type Effort, type Tried, work } from './search';
import { placeOf } from './track';

const SLOW = 240_000;
/** Enough to find the way through a hole, and quick enough for every check of the code. */
const QUICK: Effort = {
  seed: 1,
  sparse: 11,
  climbs: 6,
  tries: 40,
  finals: 3,
  finalTries: 100,
  steadyClimbs: 1,
  steadyTries: 10,
  ghostPlans: 1,
};
const RULES = 14;

const oneWay = placeOf(makeOneWay());
describe('the route report', () => {
  let report: Report;
  beforeAll(async () => {
    report = await makeReport(oneWay, undefined, QUICK);
  }, SLOW);

  it('finds one route where a wall leaves one way round the star', () => {
    expect(report.perfect.length).toBeGreaterThan(0);
    for (const row of report.perfect) expect(nameOfSide(row.tried.shape.side)).toBe('in front');
    const close = report.checks.find((c) => c.id === 'N2b')!;
    expect(close.verdict).toBe('fail');
    expect(close.says).toMatch(/^1 found/);
  });

  it('asks everything that the plan wants to know, and says what it could not measure', () => {
    const ids = report.checks.map((c) => c.id);
    for (const id of ['N2a', 'N2b', 'N2c', 'N2d', 'Z4', 'K3a', 'K3b', 'C4a', 'C4b', 'C4c'])
      expect(ids).toContain(id);
    // This map has no line of buoys.
    expect(report.checks.find((c) => c.id === 'K3a')!.verdict).toBe('not measured');
    // The slower ghosts need more of a search than this to find a way through the hole.
    expect(report.ghosts.map((g) => g.name)).toContain('Legend');
  });

  it('comes out the same twice, whatever is flown first', { timeout: SLOW }, async () => {
    const place = placeOf(makeOneWay());
    const backwards: Crew = async (jobs) =>
      [...jobs]
        .reverse()
        .map((job) => work(place, job))
        .reverse();
    const again = await makeReport(place, backwards, QUICK);
    expect(writeReport(again, 'map.svg', RULES)).toBe(writeReport(report, 'map.svg', RULES));
    expect(drawMap(again)).toBe(drawMap(report));
  });

  it('passes a check that passes in two searches of three', () => {
    const turned = (verdict: 'pass' | 'fail'): Report => ({
      ...report,
      checks: report.checks.map((c) => (c.id === 'Z4' ? { ...c, verdict } : c)),
    });
    const of = (...verdicts: ('pass' | 'fail')[]): string =>
      writeRuling(verdicts.map(turned), [1, 2, 3]);
    expect(of('pass', 'fail', 'pass')).toContain('| Z4 | PASS | 2 of 3 |');
    expect(of('pass', 'fail', 'fail')).toContain('| Z4 | FAIL | 1 of 3 |');
    expect(of('pass', 'pass', 'pass')).toContain('| K3a | NOT MEASURED |');
  });

  it('writes nothing that is not a number', () => {
    expect(writeReport(report, 'map.svg', RULES) + drawMap(report)).not.toMatch(
      /NaN|undefined|Infinity/,
    );
  });
});

describe('the check of the two clocks', () => {
  /** A steady pilot's run that leaves so late, with so much charge. */
  const run = (seconds: number, charge: number, side: number): Tried => ({
    plan: {} as Tried['plan'],
    shape: { side, height: 40, speed: 300, swept: 150 },
    flights: [{ arrived: true, seconds, charge, hits: 0, fuel: 50 } as Flown],
  });
  const ask = async (soon: Tried, long: Tried) => {
    const found = {
      perfect: { finish: [], ship: [] },
      steady: { finish: [soon], ship: [long] },
    };
    const checks = await twoClocks(found, [], async () => [], QUICK);
    return checks.find((c) => c.id === 'C4b')!;
  };

  it('passes when staying wins 2 s on the ship clock and costs 5% of the finish clock', async () => {
    const { verdict, says } = await ask(run(13.51, 1.08, 90), run(14.54, 1.95, 0));
    expect(verdict).toBe('pass');
    expect(says).toContain('or 0.84 a second');
  });

  it('fails when staying costs next to nothing, or wins too little', async () => {
    expect((await ask(run(14.2, 1.08, 90), run(14.54, 1.95, 0))).verdict).toBe('fail');
    expect((await ask(run(13.51, 1.08, 90), run(15.9, 1.4, 0))).verdict).toBe('fail');
  });
});
