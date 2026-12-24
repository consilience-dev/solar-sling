import { beforeAll, describe, expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { ghosts, momentum } from '@/sim';
import { buildCourse, chooseCourse, LADDER } from './courses';
import { defaultTuning } from './ghost-race';
import { GhostWatch } from './ghost-watch';

await fetchAllMaps();

const DT = 1 / 120;
const COURSE = chooseCourse(LADDER[0]!, 1);
const LEG = buildCourse(COURSE);

/** Where the ship was after each step, and the ring the camera was locked on. */
const path: [number, number, number][] = [];
const heard: string[] = [];
let run: ghosts.GhostRun;

/** The free camera is on from 6 to 9 s, and the stick turns the view a little. */
const viewAt = (seconds: number): ghosts.PilotView => ({
  freeCam: seconds > 6 && seconds < 9,
  lookX: 0.5,
  lookY: 0,
});

beforeAll(() => {
  const tuning = defaultTuning(LEG, { startFuel: 100 });
  const flight = momentum.createFlight(LEG, 0.8, tuning);
  const recorder = new ghosts.FlightRecorder(flight, COURSE, viewAt(0));
  const pilot = momentum.carefulPilot({ cruise: 150 });
  path.push([flight.x, flight.y, flight.z]);
  while (flight.outcome === null) {
    const hands = { ...pilot(flight) };
    if (path.length > 200 && path.length < 206) Object.assign(hands, { dodge: true, yaw: 1 });
    const input = ghosts.roundInput(hands, tuning);
    momentum.stepFlight(flight, input, DT);
    recorder.step(input, viewAt(flight.seconds));
    path.push([flight.x, flight.y, flight.z]);
    heard.push(...flight.events.map(({ type }) => type));
  }
  run = recorder.finish({ name: 'Zib', rung: 'player', when: 0 })!;
});

const where = ({ x, y, z }: momentum.Flight): number[] => [x, y, z];
const watching = (): GhostWatch => GhostWatch.of(run, LEG)!;

describe('watching a run that goes back to its last ring', () => {
  it('jumps there with the picture, and never draws the way in between', () => {
    const tuning = defaultTuning(LEG, { startFuel: 100 });
    const flight = momentum.createFlight(LEG, 0.8, tuning);
    const recorder = new ghosts.FlightRecorder(flight, COURSE, viewAt(0));
    const pilot = momentum.carefulPilot({ cruise: 150 });
    while (flight.outcome === null) {
      // It turns away from its ring at full thrust until it is lost, and then goes back.
      const isAstray = flight.returns === 0 && flight.seconds > 4;
      const astray = { ...momentum.idle(), yaw: flight.seconds < 5 ? 1 : 0, thrust: 1 };
      const hands = isAstray ? { ...astray, back: flight.offer !== null } : pilot(flight);
      const input = ghosts.roundInput(hands, tuning);
      momentum.stepFlight(flight, input, DT);
      recorder.step(input, viewAt(0));
    }
    expect(flight.returns).toBe(1);
    const watch = GhostWatch.of(recorder.finish({ name: 'Zib', rung: 'player', when: 0 })!, LEG)!;
    let jumps = 0;
    for (let frame = 0; frame < 1e4 && !watch.isOver; frame++) {
      watch.frame(DT);
      if (watch.hasJumped) jumps += 1;
      const [a, b] = [where(watch.prev), where(watch.flight)];
      expect(Math.hypot(...a.map((v, i) => v - b[i]!))).toBeLessThan(20);
    }
    expect(jumps).toBe(1);
    expect(watch.flight.outcome).toBe('arrived');
  });
});

describe('watching a run', () => {
  it('flies it exactly as it was flown, with every event once, and stops at the end', () => {
    const watch = watching();
    const events: string[] = [];
    let steps = 0;
    for (let frame = 0; frame < 1e4 && !watch.isOver; frame++) {
      watch.frame(1 / 60);
      events.push(...watch.events.map(({ type }) => type));
      const now = path.findIndex(([x, , z]) => x === watch.flight.x && z === watch.flight.z);
      expect(now).toBeGreaterThanOrEqual(steps);
      steps = now;
      expect(where(watch.prev)).toEqual(path[Math.max(0, now - 1)]);
    }
    expect(steps).toBe(path.length - 1);
    expect(events).toEqual(heard);
    expect(watch.flight.outcome).toBe('arrived');
    expect(watch.seconds).toBeCloseTo(watch.length, 6);
    watch.frame(1 / 60);
    expect(watch.events).toEqual([]);
  });

  it('plays at half and quarter speed, and holds still', () => {
    const watch = watching();
    const play = (): number => {
      const from = watch.seconds;
      for (let frame = 0; frame < 60; frame++) watch.frame(1 / 60);
      return watch.seconds - from;
    };
    play();
    expect(play()).toBeCloseTo(1, 1);
    watch.changeRate();
    expect(play()).toBeCloseTo(0.5, 1);
    watch.changeRate();
    expect(play()).toBeCloseTo(0.25, 1);
    watch.changeRate();
    expect(watch.rate).toBe(1);
    watch.isPaused = true;
    expect(play()).toBe(0);
  });

  it('goes to any moment, also while paused, and says that it jumped', () => {
    const watch = watching();
    watch.goTo(12);
    watch.isPaused = true;
    watch.frame(1 / 60);
    expect(watch.hasJumped).toBe(true);
    expect(watch.events).toEqual([]);
    expect(where(watch.flight)).toEqual(path[1440]);
    watch.back();
    watch.back();
    watch.frame(1 / 60);
    // Two presses in one frame: 12 s less 10, and the picture is up to a step behind.
    expect(Math.abs(watch.seconds - 2)).toBeLessThan(0.03);
    const step = path.findIndex(([x, , z]) => x === watch.flight.x && z === watch.flight.z);
    expect(where(watch.prev)).toEqual(path[step - 1]);
    watch.frame(1 / 60);
    expect(watch.hasJumped).toBe(false);
    watch.goTo(-3);
    watch.frame(1 / 60);
    expect(watch.seconds).toBe(0);
    watch.goTo(1e6);
    watch.frame(1 / 60);
    expect(watch.isOver).toBe(true);
    watch.again();
    watch.frame(1 / 60);
    expect([watch.seconds, watch.isPaused]).toEqual([0, false]);
  });

  it("has the pilot's own camera and hands, or the watcher's", () => {
    const watch = watching();
    const at = (seconds: number): void => {
      watch.goTo(seconds);
      watch.frame(1 / 60);
    };
    at(3);
    expect(watch.view).toEqual({ isFree: false, lookX: 0.5, lookY: 0 });
    at(7);
    expect(watch.view?.isFree).toBe(true);
    at(10);
    expect(watch.view?.isFree).toBe(false);
    at(201.5 * DT);
    expect(watch.hands.dodge).toBe(true);
    watch.changeSeat();
    expect(watch.view).toBeNull();
  });

  it('follows the rings, the same after going back', () => {
    const watch = watching();
    const at = (seconds: number): number => {
      watch.goTo(seconds);
      watch.frame(1 / 60);
      return watch.lock.index;
    };
    const early = at(5);
    expect(at(run.steps * DT - 1)).not.toBe(early);
    expect(at(5)).toBe(early);
  });

  it('marks the moves along the strip', () => {
    const dodge = run.events.find(({ name }) => name === 'dodge')!;
    const { marks } = watching();
    expect(marks.find(({ word }) => word.startsWith('DODGE'))?.at).toBe(dodge.step / run.steps);
    expect(marks.every(({ at }) => at >= 0 && at <= 1)).toBe(true);
  });

  it('is not there for a run of another course or another ship', () => {
    expect(GhostWatch.of(run, buildCourse(chooseCourse(LADDER[1]!, 1)))).toBeNull();
    expect(GhostWatch.of({ ...run, rules: { ...run.rules, model: 1 } }, LEG)).toBeNull();
    expect(GhostWatch.of({ ...run, rules: { ...run.rules, changed: true } }, LEG)).toBeNull();
  });
});
