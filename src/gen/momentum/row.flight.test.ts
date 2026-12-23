import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { ghosts, momentum } from '@/sim';
import { makeRow, ROWS, type RowOptions } from './row';

const ENTRY_W = 0.8;
const ASIDE = [-20, -10, 0, 10, 20];
const { rowPilot } = momentum;

const launch = (options: RowOptions) =>
  momentum.createFlight(makeRow(options), ENTRY_W, { ...momentum.FLIGHT_TUNING });

/** Flies the row. `x` and `y` move the start, cu, so that the pilot has to mend its aim on the way in. */
function fly(options: RowOptions, pilot: momentum.Pilot, x = 0, y = 0) {
  const s = launch(options);
  s.x += x;
  s.y += y;
  while (s.outcome === null && s.seconds < 30) momentum.stepFlight(s, pilot(s), DT);
  // Against the straight way at the speed that ships enter with.
  const lost = s.seconds - makeRow(options).lineLength / momentum.FLIGHT_TUNING.entrySpeed;
  return { s, lost };
}

/** The same pilot from 25 places round the start: how often it takes all five, and the seconds lost, in the middle. */
function measure(name: string, options: RowOptions, make: () => momentum.Pilot) {
  const all = ASIDE.flatMap((x) => ASIDE.map((y) => fly(options, make(), x, y)));
  const full = all.filter(({ s }) => s.wisps === 5).length;
  const each = [0, 1, 2, 3, 4].map((i) => all.filter(({ s }) => s.wispTaken[i] === 1).length);
  const lost = all.map((f) => f.lost).sort((a, b) => a - b);
  const arrived = all.filter(({ s }) => s.outcome === 'arrived').length;
  const span = [lost[0]!, lost[12]!, lost[24]!].map((t) => t.toFixed(2)).join(' / ');
  console.log(`${name}: all five ${full} of 25, each ${each.join(' ')}, seconds lost ${span}`);
  return { full, lost: lost[12]!, arrived };
}

describe('a row of pickups met from the side', () => {
  it.each(Object.entries(ROWS))('gives a ship that only coasts the first one, %s', (_, options) => {
    const s = launch(options);
    expect(s.leg.wisps).toHaveLength(5);
    while (s.seconds < 4) momentum.stepFlight(s, momentum.idle(), DT);
    expect([...s.wispTaken]).toEqual([1, 0, 0, 0, 0]);
  });

  it('is taken whole with one dodge, for next to no time, or with one stall, for about a second', () => {
    for (const options of Object.values(ROWS)) {
      const dodge = fly(options, rowPilot('dodge'));
      expect([dodge.s.wisps, dodge.s.dodges, dodge.s.outcome]).toEqual([5, 1, 'arrived']);
      expect(dodge.lost).toBeLessThan(0.25);
      const stall = fly(options, rowPilot('stall'));
      expect([stall.s.wisps, stall.s.stalls, stall.s.outcome]).toEqual([5, 1, 'arrived']);
      expect(stall.lost).toBeGreaterThan(0.9);
      expect(stall.lost).toBeLessThan(1.4);
    }
  });

  it('asks for a move, and forgives a stall more than a dodge', () => {
    const { slant, square } = ROWS;
    const close = {
      dodge: measure('slant, dodge', slant, () => rowPilot('dodge')),
      late: measure('slant, dodge 0.1 s late', slant, () => rowPilot('dodge', 0.1)),
      stall: measure('slant, stall', slant, () => rowPilot('stall')),
      lateStall: measure('slant, stall 0.1 s late', slant, () => rowPilot('stall', 0.1)),
      thrust: measure('slant, thrust alone', slant, () => rowPilot('thrust')),
    };
    const far = {
      dodge: measure('square, dodge', square, () => rowPilot('dodge')),
      late: measure('square, dodge 0.1 s late', square, () => rowPilot('dodge', 0.1)),
      stall: measure('square, stall', square, () => rowPilot('stall')),
      lateStall: measure('square, stall 0.1 s late', square, () => rowPilot('stall', 0.1)),
      thrust: measure('square, thrust alone', square, () => rowPilot('thrust')),
    };
    for (const row of [close, far]) {
      for (const { arrived } of Object.values(row)) expect(arrived).toBe(25);
      expect(row.stall.full).toBeGreaterThanOrEqual(20);
      expect(row.stall.full).toBeGreaterThanOrEqual(row.dodge.full);
      expect(row.dodge.full).toBeGreaterThan(row.thrust.full);
      expect(row.stall.lost - row.dodge.lost).toBeGreaterThan(0.7);
    }
    expect(close.thrust.full).toBe(0);
  });

  it('can be kept as a ghost and is proven from the course of its name', () => {
    const options = ROWS.slant;
    const flight = launch(options);
    const { id, version } = makeRow(options);
    const course = { kind: 'row', id, version, options: { ...options } };
    const recorder = new ghosts.FlightRecorder(flight, course);
    const pilot = rowPilot();
    while (flight.outcome === null) {
      const input = ghosts.roundInput(pilot(flight), flight.tuning);
      momentum.stepFlight(flight, input, DT);
      recorder.step(input);
    }
    expect(flight.wisps).toBe(5);
    const run = recorder.finish({ name: 'The row', rung: 'ace', when: 0 })!;
    expect(ghosts.isProven(run, makeRow(options))).toBe(true);
  });
});
