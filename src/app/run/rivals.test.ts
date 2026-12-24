import { expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { momentum, starRun } from '@/sim';
import { flyCrew, racersOf } from './rivals';
import { lineOf, RACE, RunSession, runTuning } from './session';

await fetchAllMaps();

it('gives the crew the times that a player with their hands would get, in every part', () => {
  const crew = flyCrew(RACE);
  expect(crew.map(({ name }) => name)).toEqual(['Legend', 'Ace', 'Pilot', 'Cadet']);
  const session = new RunSession(RACE, runTuning());
  const { run } = session;
  while (!starRun.isOver(run)) {
    const section = starRun.sectionOf(run)!;
    if (section.type === 'crossing') {
      const racers = racersOf(run, crew, null);
      expect(racers.map(({ name }) => name)).toEqual(['You', 'Legend', 'Ace', 'Pilot', 'Cadet']);
      const [you, legend] = racers;
      expect(you!.isYou).toBe(true);
      expect(you!.gate).toBeCloseTo(starRun.shipClock(run) - run.crossed, 9);
      expect(legend!.gate).toBeCloseTo(you!.gate, 9);
      expect(legend!.arrival).toBeCloseTo(you!.arrival, 9);
      while (starRun.sectionOf(run) === section) session.advance(1 / 60, momentum.idle);
      expect(starRun.shipClock(run)).toBeCloseTo(you!.arrival, 9);
      continue;
    }
    const pilot = momentum.linePilot(lineOf(section, 'legend')!);
    while (starRun.sectionOf(run) === section) session.advance(1 / 60, pilot);
  }
  for (const [i, result] of run.results.entries()) {
    const { mark: _, markAt: __, ...flown } = result;
    expect(crew[0]!.results[i]).toEqual(flown);
  }
});

it("ranks the crew by the whole race on the ship's clock, which the last board goes by", () => {
  const totals = flyCrew(RACE).map(({ results }) =>
    results.reduce((sum, { seconds }) => sum + seconds, 0),
  );
  expect(totals).toHaveLength(4);
  expect(totals).toEqual([...totals].sort((a, b) => a - b));
});

it('flies the crew through every system without a hit', () => {
  for (const { name, flights } of flyCrew(RACE))
    for (const [at, { events }] of flights)
      expect([name, at, events.filter(({ name: what }) => what === 'hit')]).toEqual([name, at, []]);
});
