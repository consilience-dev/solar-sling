import { beforeAll, describe, expect, it } from 'vitest';
import { drawMap, writeReport, writeRuling } from './draw';
import { nameOfSide } from './fly';
import { makeOneWay } from './one-way';
import { makeReport, type Report } from './report';
import { type Crew, type Effort, work } from './search';
import { placeOf } from './track';

const SLOW = 240_000;
/** Enough to find the way through a hole, and quick enough for every check of the code. */
const QUICK: Effort = {
  seed: 1,
  sparse: 11,
  climbs: 6,
  helped: 12,
  tries: 40,
  finals: 3,
  finalTries: 100,
  leaders: 1,
  rounds: 1,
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
    // The quick way and the slow ones through the hole may count apart, but they are one road.
    expect(close.says).toMatch(/^\d found: in front/);
    expect(close.says).toContain('All of them fly in the same place');
    expect(close.says).not.toMatch(/over,|under,|behind,/);
  });

  it('asks everything that the plan wants to know, and says what it could not measure', () => {
    const ids = report.checks.map((c) => c.id);
    for (const id of [
      'N2a',
      'N2b',
      'N2c',
      'N2d',
      'Z4',
      'Z16',
      'Z17',
      'K3a',
      'K3b',
      'C4a',
      'C4b',
      'C4c',
      'Z13',
    ])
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

  it('puts the best road close past both stars in the table, with how far behind it is', () => {
    const [row] = report.perfect;
    expect(report.twice).toEqual([]);
    expect(writeReport(report, 'map.svg', RULES)).not.toContain('both stars');
    const twice: Report['twice'] = [
      { clock: 'finish', behind: 4.266, row: row! },
      { clock: 'ship', behind: 0, row: row! },
    ];
    const text = writeReport({ ...report, twice }, 'map.svg', RULES);
    expect(text).toContain(
      'the best road close past both stars on the finish clock, 4.27 s behind: ',
    );
    expect(text).toContain("close past both stars on the ship's clock, and the best of all: ");
  });

  it('passes a check that passes in two searches of three, or in four of six', () => {
    const turned = (verdict: 'pass' | 'fail'): Report => ({
      ...report,
      checks: report.checks.map((c) => (c.id === 'Z4' ? { ...c, verdict } : c)),
    });
    const of = (...verdicts: ('pass' | 'fail')[]): string =>
      writeRuling(verdicts.map(turned), [1, 2, 3]);
    expect(of('pass', 'fail', 'pass')).toContain('| Z4 | PASS | 2 of 3 |');
    expect(of('pass', 'fail', 'pass', 'pass', 'fail', 'pass')).toContain('| Z4 | PASS | 4 of 6 |');
    expect(of('pass', 'fail', 'pass', 'fail', 'fail', 'pass')).toContain('| Z4 | FAIL | 3 of 6 |');
    expect(of('pass', 'fail', 'fail')).toContain('| Z4 | FAIL | 1 of 3 |');
    expect(of('pass', 'pass', 'pass')).toContain('| K3a | NOT MEASURED |');
  });

  it('names each road of the picture on a line of its own', () => {
    const rows = [...drawMap(report).matchAll(/width="22" height="5" .*?<text x="\d+" y="(\d+)"/g)];
    expect(rows.length).toBeGreaterThan(1);
    expect(new Set(rows.map((r) => r[1])).size).toBe(rows.length);
  });

  it('writes nothing that is not a number', () => {
    expect(writeReport(report, 'map.svg', RULES) + drawMap(report)).not.toMatch(
      /NaN|undefined|Infinity/,
    );
  });
});
