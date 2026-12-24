import { expect, it } from 'vitest';
import { fetchedMap } from '@/pieces';
import { fetchAllMaps } from '@/pieces/test-kit';
import { crossing, momentum, starRun } from '@/sim';
import { flyCrew, racersOf, resultsOf } from './rivals';
import { FIRST_RUN, RAPIDITY, RunSession, runTuning } from './session';

await fetchAllMaps();
const home = FIRST_RUN.sections[0] as starRun.SystemSection;

it('gives the crew the times that a player with their hands would get', () => {
  const crew = flyCrew(home, runTuning(), RAPIDITY);
  expect(crew.map(({ name }) => name)).toEqual(['Legend', 'Ace', 'Pilot', 'Cadet']);
  const session = new RunSession(FIRST_RUN, runTuning());
  const pilot = momentum.linePilot(fetchedMap(home.map)!.lines!().legend);
  while (session.run.system) session.advance(1 / 60, pilot);
  const [mine] = session.run.results;
  expect(crew[0]).toMatchObject({ seconds: mine!.seconds, charge: mine!.charge });

  const racers = racersOf(session.run, 4.2, crew, [mine!]);
  expect(racers.map(({ name }) => name)).toEqual([
    ...['You', 'Legend', 'Ace', 'Pilot', 'Cadet', 'Last time'],
  ]);
  expect(racers[0]!.isYou).toBe(true);
  expect(racers[0]!.arrival).toBe(mine!.seconds + crossing.secondsAboard(4.2, mine!.charge));

  // The Legend's whole run is the one that the same hands would have flown to the end.
  while (!starRun.isOver(session.run)) session.advance(1 / 60, pilot);
  const whole = resultsOf(session.run, 4.2, crew[0]!);
  for (const [i, result] of session.run.results.entries()) {
    const { mark: _, markAt: __, ...flown } = result;
    expect(whole[i]).toEqual(flown);
  }
});
