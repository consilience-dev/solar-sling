import { expect, it } from 'vitest';
import { fetchedMap } from '@/pieces';
import { fetchAllMaps } from '@/pieces/test-kit';
import { crossing, momentum, type starRun } from '@/sim';
import { flyCrew, racersOf } from './rivals';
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
});
