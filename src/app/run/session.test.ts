import { describe, expect, it } from 'vitest';
import { fetchedMap } from '@/pieces';
import { fetchAllMaps } from '@/pieces/test-kit';
import { TURN } from '@/render/crossing/depart';
import { crossing, momentum, starRun } from '@/sim';
import { arrivalOf } from '../crossing/next-star';
import { applySettings, DEFAULTS } from '../proto/tune';
import { buildSystem, FIRST_RUN, RACE, RunSession, runLine, runTuning, setDown } from './session';

const FRAME = 1 / 60;
type Hands = (s: momentum.Flight) => momentum.FlightInput;

function flyThrough(hands: Hands, frame = FRAME): RunSession {
  const session = new RunSession(FIRST_RUN, runTuning());
  for (let t = 0; !starRun.isOver(session.run); t += frame) {
    if (t > 90) throw new Error('never arrives');
    session.advance(frame, hands);
  }
  return session;
}
await fetchAllMaps();
const lines = fetchedMap('lighthouse')!.lines!();
const pilots = Object.entries(lines);

describe('the first run, flown by the four pilots of the Lighthouse', () => {
  it.each(pilots)('%s: both clocks agree with the sums', (_, line) => {
    const { run } = flyThrough(momentum.linePilot(line));
    const [system, over] = run.results;
    expect(system!.charge).toBeGreaterThanOrEqual(1);
    const aboard = crossing.secondsAboard(4.2, system!.charge);
    expect(Math.abs(starRun.shipClock(run) - system!.seconds - aboard)).toBeLessThan(0.01);
    expect(over!.charge).toBe(system!.charge);
    const { years, seconds } = starRun.galaxyClock(run);
    expect(years).toBe(4.2);
    expect(Math.abs(seconds - system!.seconds - 2 * crossing.CROSSING_TUNING.k)).toBeLessThan(0.01);
  });

  it('gives the same result again from the same hands, at another frame rate', () => {
    const line = lines.legend;
    const hands: momentum.FlightInput[] = [];
    const pilot = momentum.linePilot(line);
    const first = flyThrough((s) => {
      const input = pilot(s);
      hands.push({ ...input });
      return input;
    });
    let on = 0;
    const second = flyThrough(() => hands[on++]!, 1 / 144);
    expect(second.run.results).toEqual(first.run.results);
    expect(on).toBe(hands.length);
  });

  it('loses no time at the gate', () => {
    const pilot = momentum.linePilot(lines.ace);
    const session = new RunSession(FIRST_RUN, runTuning());
    let clock = 0;
    while (session.run.system) {
      session.advance(0.013, pilot);
      clock += 0.013;
    }
    expect(starRun.shipClock(session.run)).toBeCloseTo(clock, 9);
    expect(session.flight.outcome).toBe('arrived');
  });

  it('keeps the sky at rest through the whole system', () => {
    const { flight } = flyThrough(momentum.linePilot(lines.cadet));
    expect(flight.topW).toBe(0);
  });

  it('flies the crossing again with the same charge, as practice', () => {
    const session = flyThrough(momentum.linePilot(lines.ace));
    session.restart();
    expect(starRun.shipClock(session.run)).toBe(0);
    const pilot = momentum.linePilot(lines.ace);
    while (session.run.system) session.advance(FRAME, pilot);
    session.advance(3, pilot);
    const { charge } = session.run.results[0]!;
    session.restartSection();
    expect(session.run.system).toBeNull();
    expect(session.run.moment.level).toBe(0);
    expect(session.run.results[0]!.charge).toBe(charge);
    expect(runLine(session.run)).toContain('practice');
  });

  it('compares a run with the last whole one, not with practice or one given up', () => {
    const session = flyThrough(momentum.linePilot(lines.ace));
    const { results } = session.run;
    session.restart();
    expect(session.before).toBe(results);
    session.advance(1, momentum.linePilot(lines.ace));
    session.restart();
    expect(session.before).toBe(results);
    session.restartSection();
    const pilot = momentum.linePilot(lines.cadet);
    for (let t = 0; t < 90 && !starRun.isOver(session.run); t += FRAME)
      session.advance(FRAME, pilot);
    expect(starRun.isOver(session.run)).toBe(true);
    session.restart();
    expect(session.before).toBe(results);
  });

  it('gives the crew the ship that the player has: no keel, and no boosts on arrival', () => {
    const crew = runTuning();
    const { keelBite, startCharges, thrust } = crew;
    for (const device of ['pad', 'keys'] as const) {
      const player = runTuning();
      applySettings(DEFAULTS, player, device);
      expect(player).toMatchObject({ keelBite, startCharges, thrust });
    }
    expect([keelBite, startCharges]).toEqual([0, 0]);
  });

  it('shows the coast in two seconds, and counts all of it', () => {
    const session = new RunSession(FIRST_RUN, runTuning());
    const pilot = momentum.linePilot(lines.legend);
    while (session.run.system) session.advance(FRAME, pilot);
    const { aboard, burn, coast } = session.run.crossing!;
    expect(coast).toBeGreaterThan(4);
    let watched = session.shown;
    while (!starRun.isOver(session.run)) {
      session.advance(FRAME, pilot);
      watched += FRAME;
    }
    expect(Math.abs(watched - 2 * burn - 2)).toBeLessThan(2 * FRAME);
    expect(session.run.results[1]!.seconds).toBe(aboard);
  });

  it('knows its systems by id and version', () => {
    expect(() => buildSystem({ type: 'system', map: 'lighthouse', version: 99 })).toThrow();
    expect(() => buildSystem({ type: 'system', map: 'elsewhere', version: 1 })).toThrow();
  });
});

describe('the race of two systems', () => {
  /** From one Lighthouse to another, which leaves the pilot every side to pick. */
  const FREE: starRun.RunPlan = {
    ...RACE,
    sections: [RACE.sections[0]!, RACE.sections[1]!, RACE.sections[0]!, RACE.sections[3]!],
  };
  /** Flies to the second system, with the stick held so in the crossing to it. */
  const toSecond = (stick: { x: number; y: number }, plan = FREE) => {
    const session = new RunSession(plan, runTuning());
    const pilot = momentum.linePilot(lines.legend);
    while (!(session.run.system && session.run.results.length > 0)) {
      if (session.run.results.length > 0) session.steer({ ...stick, back: false });
      session.advance(FRAME, pilot);
    }
    return session;
  };
  const shellOf = (id: string) => arrivalOf(fetchedMap(id)!.build(1, {}))!;

  /** Through the opening, with the stick held so. */
  const toFirst = (stick: { x: number; y: number }) => {
    const session = new RunSession(RACE, runTuning());
    let watched = 0;
    for (; !session.run.system; watched += FRAME) {
      expect(starRun.shipClock(session.run)).toBe(0);
      session.steer({ ...stick, back: false });
      session.advance(FRAME, momentum.idle);
    }
    return { session, watched };
  };

  it('opens on the last seconds of a brake, which no clock counts', () => {
    const { session, watched } = toFirst({ x: 0, y: 1 });
    expect(Math.abs(watched - RACE.opening!.seconds)).toBeLessThan(2 * FRAME);
    const { run, flight } = session;
    expect(run.opened).toEqual({ mark: { right: 0, up: 1 }, markAt: expect.any(Number) });
    expect(run.opened!.markAt).toBeGreaterThan(2.9);
    expect(run.results).toEqual([]);
    expect([starRun.shipClock(run), starRun.galaxyClock(run)]).toEqual([
      0,
      { years: 0, seconds: 0 },
    ]);
    expect(flight).toMatchObject(crossing.arrivalAt(shellOf('lighthouse'), { right: 0, up: 1 }));
    // Tail first, as from every crossing.
    expect(session.isInHand).toBe(false);
    session.advance(TURN + FRAME, momentum.idle);
    expect(session.isInHand).toBe(true);
  });

  it('starts the first system again on the same mark, and the whole race in its opening', () => {
    const { session } = toFirst({ x: 0, y: 1 });
    const { x, y, z } = session.flight;
    session.advance(1, momentum.idle);
    session.restartSection();
    expect(session.flight).toMatchObject({ x, y, z, seconds: 0 });
    expect([session.isInHand, session.run.isPractice]).toEqual([true, true]);
    session.restart();
    expect(starRun.isOpening(session.run)).toBe(true);
    expect(session.run.isPractice).toBe(false);
    expect(session.run.approach!.mark).toEqual(shellOf('lighthouse').own);
  });

  it('begins the opening again without calling it practice', () => {
    const session = new RunSession(RACE, runTuning());
    const start = session.run.moment.secondsLeft;
    session.steer({ x: 0, y: 1, back: false });
    session.advance(1, momentum.idle);
    session.restartSection();
    expect(session.run.moment.secondsLeft).toBe(start);
    expect(session.run.isPractice).toBe(false);
  });

  it('shows where the last whole race came into each system', () => {
    const { session } = toFirst({ x: 0, y: 1 });
    const { opened } = session.run;
    for (let t = 0; !starRun.isOver(session.run) && t < 90; t += FRAME)
      session.advance(FRAME, momentum.idle);
    const second = session.run.results[1]!;
    session.restart();
    expect(session.arrivalBefore).toEqual(opened);
    while (session.run.results.length < 1) session.advance(FRAME, momentum.idle);
    expect(session.arrivalBefore).toEqual({ mark: second.mark, markAt: second.markAt });
  });

  it('sets the ship down where the pilot chose, or on the mark of the computer', () => {
    const own = toSecond({ x: 0, y: 0 });
    const ownResult = own.run.results[1]!;
    expect(Math.abs(ownResult.mark!.right - shellOf('lighthouse').own.right)).toBeLessThan(0.002);
    expect(ownResult.markAt).toBe(0.5);
    const left = toSecond({ x: -1, y: 0 });
    const result = left.run.results[1]!;
    expect(result.mark).toEqual({ right: -1, up: 0 });
    // At once, as the ship turned.
    expect(result.markAt).toBeGreaterThan(2);
    // Where it arrives changes neither clock.
    expect(result.seconds).toBe(ownResult.seconds);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    const { x, y, z, vx, vy, vz } = left.flight;
    expect({ x, y, z, vx, vy, vz }).toEqual(
      crossing.arrivalAt(shellOf('lighthouse'), { right: -1, up: 0 }),
    );
    expect(left.flight.seconds).toBe(0);
    expect(left.flight.charge).toBe(0);
  });

  it('leaves the arrival at the Pair to the computer, whatever the stick does', () => {
    const [pushed, left] = [toSecond({ x: 0, y: 1 }, RACE), toSecond({ x: 0, y: 0 }, RACE)];
    expect(pushed.run.results[1]).toEqual(left.run.results[1]);
  });

  it('starts the second system again on the same mark', () => {
    const session = toSecond({ x: 0, y: 1 });
    const { x, y, z } = session.flight;
    session.advance(1, momentum.idle);
    session.restartSection();
    session.advance(0, momentum.idle);
    expect(session.flight).toMatchObject({ x, y, z, seconds: 0 });
    expect(session.run.results.length).toBe(2);
  });

  it.each([
    ['right', 1, 0],
    ['over', 0, 1],
    ['under', 0, -1],
    ['left', -1, 0],
  ])('carries idle hands on to the end from the %s side', (_, x, y) => {
    const session = toSecond({ x, y });
    for (let t = 0; !starRun.isOver(session.run) && t < 90; t += FRAME)
      session.advance(FRAME, momentum.idle);
    expect(starRun.isOver(session.run)).toBe(true);
    expect(session.run.results.map(({ type }) => type)).toEqual([
      ...['system', 'crossing', 'system', 'crossing'],
    ]);
    // Nothing is chosen where the race ends.
    expect(session.run.results[3]!.mark).toBeUndefined();
    expect(starRun.galaxyClock(session.run).years).toBeCloseTo(8.4, 9);
  });

  it.each(['lighthouse', 'pair'])(
    'brings a ship that nobody flies through the gate from every side: %s',
    (id) => {
      const leg = fetchedMap(id)!.build(1, {});
      for (let side = 0; side < 360; side += 15) {
        const angle = (side * Math.PI) / 180;
        const flight = setDown(leg, runTuning(), { right: Math.cos(angle), up: Math.sin(angle) });
        while (flight.outcome === null && flight.seconds < 40)
          momentum.stepFlight(flight, momentum.idle(), 1 / 120);
        expect([side, flight.outcome, flight.hits]).toEqual([side, 'arrived', 0]);
      }
    },
  );

  it('gives the hands the ship as soon as it has come round, and not before', () => {
    const second = () => {
      const session = new RunSession(RACE, runTuning());
      const pilot = momentum.linePilot(lines.legend);
      while (session.run.results.length < 2) session.advance(FRAME, pilot);
      return session;
    };
    const [flown, idle] = [second(), second()];
    const pushes = () => ({ ...momentum.idle(), thrust: true, yaw: 1 });
    while (flown.flight.seconds < TURN - FRAME) {
      flown.advance(FRAME, pushes);
      idle.advance(FRAME, momentum.idle);
      expect(flown.flight.nose).toEqual(idle.flight.nose);
      expect(flown.flight.vx).toBe(idle.flight.vx);
    }
    for (let i = 0; i < 3; i++) flown.advance(FRAME, pushes);
    expect(flown.flight.thrusting).toBe(true);
    // Begun again it stands with its nose ahead, so there is nothing to wait for.
    flown.restartSection();
    flown.advance(FRAME, pushes);
    expect(flown.flight.thrusting).toBe(true);
  });
});
