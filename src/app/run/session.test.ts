import { describe, expect, it } from 'vitest';
import { fetchedMap } from '@/pieces';
import { fetchAllMaps } from '@/pieces/test-kit';
import { crossing, momentum, starRun } from '@/sim';
import { NEXT_SHELL } from '../crossing/next-star';
import { applySettings, DEFAULTS } from '../proto/tune';
import { buildSystem, FIRST_RUN, RunSession, runLine, runTuning } from './session';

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

  it('arrives where the pilot put the mark, or on the one of the computer', () => {
    const fly = (stick: { x: number; y: number }) => {
      const session = new RunSession(FIRST_RUN, runTuning());
      const pilot = momentum.linePilot(lines.legend);
      while (!starRun.isOver(session.run)) {
        session.steer({ ...stick, back: false });
        session.advance(FRAME, pilot);
      }
      return session.run.results[1]!;
    };
    const own = fly({ x: 0, y: 0 });
    expect(own.mark!.right).toBeCloseTo(NEXT_SHELL.own.right, 2);
    expect(own.markAt).toBe(0.5);
    const moved = fly({ x: 1, y: 0 });
    expect(moved.mark).toEqual({ right: 1, up: 0 });
    // At once, as the ship turned.
    expect(moved.markAt).toBeGreaterThan(2);
    // Where it arrives changes neither clock.
    expect(moved.seconds).toBe(own.seconds);
    expect(JSON.parse(JSON.stringify(moved))).toEqual(moved);
  });

  it('knows its systems by id and version', () => {
    expect(() => buildSystem({ type: 'system', map: 'lighthouse', version: 99 })).toThrow();
    expect(() => buildSystem({ type: 'system', map: 'elsewhere', version: 1 })).toThrow();
  });
});
