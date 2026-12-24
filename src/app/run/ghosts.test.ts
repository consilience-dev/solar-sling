import { describe, expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { ghosts, momentum, starRun } from '@/sim';
import { RaceGhosts, rivalFor, standing, totalOf } from './ghosts';
import { type CrewRun, flyCrew } from './rivals';
import { FIRST_RUN, RACE, RunSession, runTuning } from './session';

await fetchAllMaps();
const crew = flyCrew(RACE, runTuning());
const nameOf = (best: number | null) => rivalFor(crew, best)?.name;
const [legend, ace, pilot, cadet] = crew.map(({ results }) => totalOf(results)) as [
  ...[number, number, number, number],
];
const NOBODY = { charge: 0 };

describe('the one to beat', () => {
  it('is the Pilot on a first race, and then whoever is just ahead of the best', () => {
    expect(nameOf(null)).toBe('Pilot');
    expect(nameOf(cadet + 5)).toBe('Cadet');
    expect(nameOf(cadet - 0.1)).toBe('Pilot');
    expect(nameOf(pilot - 0.1)).toBe('Ace');
    expect(nameOf(ace)).toBe('Legend');
    expect(nameOf(legend - 1)).toBe('Legend');
    expect(rivalFor([], null)).toBeNull();
  });

  it('is told of in the whole race, not in the system', () => {
    const third = crew[2]!;
    const there = (one: CrewRun) => totalOf(one.results.slice(0, 2));
    const say = (one: CrewRun, mine: number) => standing(one, crew, 2, mine);
    expect(standing(third, crew, 0, 0)).toBe('The Pilot flies with you.');
    expect(say(third, there(third) + 3.21)).toBe('The Pilot is 3.2 s ahead in the race.');
    expect(say(third, there(third) + 0.01)).toBe('The Pilot is level with you in the race.');
    const quickest = Math.min(...crew.map(there));
    // Ahead of the rival, and behind somebody else.
    const late = Math.max(...crew.map(there));
    const last = crew.find((one) => there(one) === late)!;
    expect(say(last, late - 0.5)).toBe(`The ${last.name} is 0.5 s behind in the race.`);
    expect(say(third, quickest - 1.5)).toBe('You lead the race by 1.5 s.');
  });
});

describe('the ships of the crew', () => {
  it('take the time through a system that they take outside of a race', () => {
    const alone = flyCrew(FIRST_RUN, runTuning());
    for (const [i, { flights, results }] of crew.entries()) {
      expect([...flights.keys()]).toEqual([0, 2]);
      expect(
        Math.abs(ghosts.secondsOf(flights.get(0)!) - alone[i]!.results[0]!.seconds),
      ).toBeLessThan(0.01);
      expect(Math.abs(ghosts.secondsOf(flights.get(2)!) - results[2]!.seconds)).toBeLessThan(0.01);
    }
  });

  it('come in beside a pilot who arrives on the same mark, and go with the clock', () => {
    const flying = new RaceGhosts();
    const session = new RunSession(RACE, runTuning());
    while (!session.isThere) session.advance(1 / 60, momentum.idle);
    flying.enter(crew, 0);
    const away = () => {
      const { flight, run } = session;
      const ships = flying.ships(flight.seconds, flight, starRun.turnLeft(run));
      expect(ships).toHaveLength(4);
      return Math.max(
        ...ships.map(({ pose: { x, y, z } }) =>
          Math.hypot(x - flight.x, y - flight.y, z - flight.z),
        ),
      );
    };
    for (; !session.run.system; session.advance(1 / 60, momentum.idle))
      expect(away()).toBeLessThan(0.1);
    session.advance(3, momentum.idle);
    expect(away()).toBeGreaterThan(5);
  });

  it('leave a while after their gate, and point the way only while they are ahead', () => {
    const flying = new RaceGhosts();
    flying.enter([crew[0]!], 0);
    const seconds = ghosts.secondsOf(crew[0]!.flights.get(0)!);
    expect(flying.ships(0, NOBODY)[0]!.isAhead).toBe(false);
    expect(flying.ships(seconds, NOBODY)[0]!.isAhead).toBe(true);
    expect(flying.ships(seconds, { charge: 100 })[0]!.isAhead).toBe(false);
    expect(flying.ships(seconds + 2, NOBODY)).toEqual([]);
  });

  it('show their moves again in a system that is begun again', () => {
    const flying = new RaceGhosts();
    const seen = () => {
      flying.enter([crew[0]!], 0);
      let count = 0;
      for (let t = 0; t < 8; t += 0.05) count += flying.ships(t, NOBODY)[0]?.events.length ?? 0;
      return count;
    };
    const first = seen();
    expect(first).toBeGreaterThan(0);
    expect(seen()).toBe(first);
  });
});
