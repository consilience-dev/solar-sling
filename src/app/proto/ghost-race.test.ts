import { beforeAll, describe, expect, it } from 'vitest';
import { ghosts, momentum } from '@/sim';
import { buildCourse, chooseCourse } from './adapter';
import type { Ship } from './commands';
import { defaultTuning, GhostRace } from './ghost-race';

const ENTRY_W = 0.8;
const MODEL = { startFuel: 100 };
const DT = 1 / 120;
const COURSE = chooseCourse(2, 1);
const LEG = buildCourse(COURSE);
const ME = { name: 'Zib', rung: 'player', when: 0 } as const;

type Change = (tuning: momentum.FlightTuning, seconds: number) => void;

/** A flight of the player's, with a test pilot for hands. */
function fly(
  cruise: number,
  change?: Change,
  course = COURSE,
  ship: Ship = 'keel',
): ghosts.GhostRun {
  const leg = course === COURSE ? LEG : buildCourse(course);
  const tuning = defaultTuning(leg, MODEL, ship);
  const flight = momentum.createFlight(leg, ENTRY_W, tuning);
  const recorder = new ghosts.FlightRecorder(flight, course);
  const pilot = momentum.carefulPilot({ cruise });
  while (flight.outcome === null) {
    const input = ghosts.roundInput(pilot(flight), tuning);
    momentum.stepFlight(flight, input, DT);
    recorder.step(input);
    change?.(tuning, flight.seconds);
  }
  return recorder.finish(ME)!;
}

/** On course 2, with all simulated ghosts ready. */
function race(): GhostRace {
  const made = new GhostRace(ENTRY_W, MODEL);
  begin(made);
  for (let frame = 0; frame < 700; frame++) made.work();
  return made;
}
const begin = (made: GhostRace): void =>
  made.start(COURSE, { leg: LEG, tuning: defaultTuning(LEG, MODEL) });
const onOf = (made: GhostRace): string[] =>
  made
    .rivals()
    .filter(({ isOn }) => isOn)
    .map(({ id }) => id);

const runs = {} as Record<'slow' | 'middle' | 'quick', ghosts.GhostRun>;
beforeAll(() => {
  runs.slow = fly(120);
  runs.middle = fly(150);
  runs.quick = fly(170);
});

describe('the best', () => {
  it('is only compared with flights under the same settings', () => {
    const made = race();
    made.finish(runs.quick);
    const strong = { ...defaultTuning(LEG, MODEL), thrust: 200 };
    made.start(COURSE, { leg: LEG, tuning: strong });
    expect(made.best).toBeNull();
    begin(made);
    expect(made.best?.seconds).toBeGreaterThan(0);
  });
});

describe('the ghosts of a course', () => {
  it('come a little at a time, the Pilot first, and only the Pilot is on', () => {
    const made = new GhostRace(ENTRY_W, MODEL);
    begin(made);
    made.work();
    expect(made.rivals()).toEqual([]);
    expect(made.ships(0.1).every((ship) => ship === null)).toBe(true);
    for (let frame = 0; frame < 90; frame++) made.work();
    expect(made.rivals().map(({ id }) => id)).toEqual(['pilot']);
    for (let frame = 0; frame < 600; frame++) made.work();
    expect(made.rivals().map(({ id }) => id)).toEqual(['cadet', 'pilot', 'ace']);
    expect(onOf(made)).toEqual(['pilot']);
  });

  it('take only what a frame can spare while the player flies', () => {
    const readyAfter = (millisecondsALook: number): number => {
      const made = new GhostRace(ENTRY_W, MODEL);
      begin(made);
      let now = 0;
      const clock = (): number => {
        now += millisecondsALook;
        return now;
      };
      let frames = 0;
      while (made.rivals().length === 0 && frames < 3000) {
        made.work(true, clock);
        frames += 1;
      }
      return frames;
    };
    // On a fast computer they are ready as soon as on a card, on a slow one the flight comes first.
    const quick = readyAfter(0);
    expect(quick).toBeLessThan(100);
    expect(readyAfter(0.4)).toBeGreaterThan(4 * quick);
    expect(readyAfter(5)).toBeGreaterThan(readyAfter(0.4));
    expect(readyAfter(5)).toBeLessThan(3000);
  });

  it('fly beside the player on the same clock, with each of their moves once', () => {
    const made = race();
    const pilot = made.runOf('pilot')!;
    const seen: ghosts.GhostEvent[] = [];
    for (let seconds = 0; seconds < ghosts.secondsOf(pilot) + 1; seconds += 1 / 60) {
      const ship = made.ships(seconds)[0]!;
      seen.push(...ship.events);
      const { x, z } = ghosts.poseAt(pilot, seconds, ghosts.newPose());
      expect([ship.pose.x, ship.pose.z]).toEqual([x, z]);
    }
    expect(seen).toEqual(pilot.events);
    // It has arrived, and leaves the picture.
    expect(made.ships(ghosts.secondsOf(pilot) + 2)[0]).toBeNull();
    // The next flight.
    begin(made);
    expect(made.ships(0.5)[0]!.label).toBe('Pilot');
  });

  it('keep their places when another is switched off, and at most four are on', () => {
    const made = race();
    made.finish(runs.slow);
    expect(made.toggle('ace')).toBe(true);
    expect(made.toggle('cadet')).toBe(true);
    const names = (): (string | undefined)[] => made.ships(1).map((ship) => ship?.label);
    const before = names();
    expect(before.filter(Boolean)).toHaveLength(4);
    expect(made.toggle('last')).toBe(false);
    expect(made.toggle('nobody')).toBe(false);
    made.toggle('ace');
    expect(names()).toEqual(before.map((name) => (name === 'Ace' ? undefined : name)));
  });

  it('are none in free flight', () => {
    const made = new GhostRace(ENTRY_W, MODEL);
    const choice = chooseCourse(0, 1);
    made.start(choice, { leg: buildCourse(choice), tuning: momentum.FLIGHT_TUNING });
    made.work();
    expect(made.rivals()).toEqual([]);
    expect(made.finish(null)).toEqual({ isBest: false, before: null, lines: [], splits: [] });
  });
});

describe('the player against them', () => {
  it('sees the gap at each ring', () => {
    const made = race();
    const ring = made.runOf('pilot')!.events.find(({ name }) => name === 'ring')!;
    const [gap] = made.gaps(ring.index, ring.step * DT + 1.2);
    expect(gap).toMatchObject({ name: 'Pilot', text: '+1.2 s' });
  });

  it('has a ghost ahead that has taken more rings, until it takes them too', () => {
    const made = race();
    const [first] = made.runOf('pilot')!.events.filter(({ name }) => name === 'ring');
    const at = first!.step * DT;
    const isAhead = (seconds: number) => made.ships(seconds)[0]!.isAhead;
    expect([isAhead(at - 0.1), isAhead(at + 0.1)]).toEqual([false, true]);
    made.gaps(first!.index, at + 0.2);
    expect(isAhead(at + 0.2)).toBe(false);
    begin(made);
    expect(isAhead(at + 0.1)).toBe(true);
  });

  it('has the best kept, and reads who won', () => {
    const made = race();
    const first = made.finish(runs.middle);
    expect(first).toMatchObject({ isBest: true, before: null });
    expect(first.lines).toEqual([expect.stringMatching(/^You beat the Pilot by \d+\.\d s\.$/)]);
    expect(onOf(made)).toEqual(['ace', 'best']);

    const second = made.finish(runs.slow);
    expect(second.isBest).toBe(false);
    expect(second.lines[1]).toMatch(/^Your best beat you by /);
    expect(made.best!.seconds).toBe(ghosts.secondsOf(runs.middle));

    expect(made.finish(runs.quick, false).isBest).toBe(false);
    expect(made.finish(runs.quick)).toMatchObject({ isBest: true, before: { missed: 0 } });
  });

  it('gets no best from a flight past the rings, however quick', () => {
    const made = race();
    made.finish(runs.slow);
    const events = runs.slow.events.filter(({ name, index }) => name !== 'ring' || index > 2);
    const short = { ...runs.middle, events };
    expect(made.finish({ ...short, steps: runs.middle.steps }).isBest).toBe(false);
  });

  it('gets neither a best nor a ghost from practice', () => {
    const made = race();
    const practice = fly(150, (tuning, seconds) => {
      if (seconds > 3) tuning.thrust = 130;
    });
    expect(made.finish(practice)).toMatchObject({ isBest: false });
    expect(made.rivals().map(({ id }) => id)).toEqual(['cadet', 'pilot', 'ace']);
  });
});

describe('ships with a keel and ships without', () => {
  const without = { leg: LEG, tuning: defaultTuning(LEG, MODEL, 'free') };

  it('have their own ghosts and their own best', () => {
    const made = race();
    made.finish(runs.quick);
    expect(made.best).not.toBeNull();
    made.start(COURSE, without);
    expect(made.best).toBeNull();
    expect(made.rivals()).toEqual([]);
    begin(made);
    expect(made.best).not.toBeNull();
    expect(made.rivals().length).toBeGreaterThan(3);
  });

  it('are not raced against each other from a run code either', () => {
    const made = race();
    const result = made.paste(ghosts.writeRunCode(fly(140, undefined, COURSE, 'free'))!);
    expect(result).toMatchObject({ ok: true, isHere: false });
    expect(result.words).toBe('Zib is in the list. It is on course 2, in free flight, as before.');
    expect(made.rivals()).toHaveLength(3);
    expect(made.paste(ghosts.writeRunCode(fly(140, undefined, COURSE, 'both'))!).words).toBe(
      'Zib is in the list. It is on course 2, with the keel and the sling.',
    );
    made.start(COURSE, without);
    expect(made.rivals().map(({ name }) => name)).toEqual(['Zib']);
  });
});

describe('a pasted run', () => {
  it('joins the list, switched on, and only once', () => {
    const made = race();
    const code = ghosts.writeRunCode(runs.middle)!;
    const pasted = made.paste(code);
    expect(pasted).toMatchObject({ ok: true, isHere: true, words: 'Zib is in the list.' });
    made.paste(code);
    const lines = made.rivals().filter(({ name }) => name === 'Zib');
    expect(lines).toMatchObject([{ isOn: true, canRace: true, note: '' }]);
    expect(onOf(made)).toContain('pilot');
  });

  it('waits on its own course, and says which that is', () => {
    const made = race();
    const other = chooseCourse(3, 1.5);
    const result = made.paste(ghosts.writeRunCode(fly(140, undefined, other))!);
    expect(result).toMatchObject({ ok: true, isHere: false });
    expect(result.words).toBe(
      'Zib is in the list. It is on course 3, with the rocks slider at 1.5.',
    );
    expect(made.rivals()).toHaveLength(3);
    const leg = buildCourse(other);
    made.start(other, { leg, tuning: defaultTuning(leg, MODEL) });
    expect(onOf(made)).toEqual([(result as { id: string }).id]);
  });

  it('is refused in words when it is broken, forged, or of a course that is not there', () => {
    const made = race();
    const words = (run: ghosts.GhostRun): string => made.paste(ghosts.writeRunCode(run)!).words;
    expect(made.paste('hello')).toEqual({ ok: false, words: ghosts.CODE_WORDS.notACode });
    const hands = runs.middle.hands.slice();
    // The stick of the fifth change.
    hands[4 * (runs.middle.handNames.axes.length + 1)]! += 9;
    expect(words({ ...runs.middle, hands })).toMatch(/does not fly the way it says/);
    const { course, rules } = runs.middle;
    const lost: ghosts.GhostCourse = { ...course, options: [['density', 1e4]] };
    expect(words({ ...runs.middle, course: lost })).toBe(ghosts.FIT_WORDS.course);
    expect(words({ ...runs.middle, course: { ...course, stamp: 1 } })).toBe(
      ghosts.FIT_WORDS.course,
    );
    expect(words({ ...runs.middle, rules: { ...rules, model: 1 } })).toBe(ghosts.FIT_WORDS.rules);
    expect(made.rivals()).toHaveLength(3);
  });
});
