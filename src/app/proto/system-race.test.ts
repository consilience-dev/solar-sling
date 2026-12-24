import { beforeAll, describe, expect, it } from 'vitest';
import { lighthouseLines, makeLighthouse } from '@/gen/momentum';
import { fetchAllMaps } from '@/pieces/test-kit';
import { ghosts, momentum } from '@/sim';
import { buildCourse, LIGHTHOUSE, PAIR } from './courses';
import { arrivalSeconds } from './crossing';
import { defaultTuning, GhostRace, type SplitNews } from './ghost-race';
import { deviceHome, type RunHome, runKey } from './run-home';

await fetchAllMaps();

const ENTRY_W = 0.8;
const MODEL = { startFuel: 100 };
const DT = 1 / 120;
const LEG = makeLighthouse();
const LINES = lighthouseLines();
const MARKS = ['Quarter charge', 'Half charge', 'Three quarters', 'Gate open'];
const settings = () => defaultTuning(LEG, MODEL);

/** The player's flight round the star, on one of the ghosts' lines but at a pace of its own. */
function fly(
  share: number,
  change: Partial<momentum.FlightTuning> = {},
  each = noStep,
  line = LINES.legend,
) {
  const tuning = { ...settings(), ...change };
  const flight = momentum.createFlight(LEG, ENTRY_W, tuning);
  const recorder = new ghosts.FlightRecorder(flight, LIGHTHOUSE);
  const stops = line.stops.map((s) => ({ ...s, speed: s.speed * share }));
  const pilot = momentum.linePilot({ stops });
  while (flight.outcome === null) {
    const input = ghosts.roundInput(pilot(flight), tuning);
    momentum.stepFlight(flight, input, DT);
    recorder.step(input);
    each(flight);
  }
  return recorder.finish({ name: 'Zib', rung: 'player', when: 0 })!;
}
const arrival = (of: ghosts.GhostRun): number =>
  arrivalSeconds(ghosts.secondsOf(of), ghosts.resultOf(of, LEG).charge! / 100);
const noStep = (_: momentum.Flight): void => {};

const begin = (made: GhostRace, change = {}): void =>
  made.start(LIGHTHOUSE, { leg: LEG, tuning: { ...settings(), ...change } });

function race(home?: RunHome): GhostRace {
  const made = new GhostRace(ENTRY_W, MODEL, home);
  begin(made);
  for (let frame = 0; frame < 400; frame++) made.work();
  return made;
}

let run: ghosts.GhostRun;
beforeAll(() => {
  run = fly(0.85);
});

describe('the ghosts of the Lighthouse', () => {
  it('are four, each at the next star before the one below it, with the Pilot on', () => {
    const lines = race().rivals();
    expect(lines.map(({ id }) => id)).toEqual(['cadet', 'pilot', 'ace', 'legend']);
    lines.slice(1).forEach(({ seconds }, i) => {
      // How large a step is, is for the map. All four have about the same crossing in their time.
      expect(seconds).toBeLessThan(lines[i]!.seconds);
    });
    expect(lines.filter(({ isOn }) => isOn).map(({ id }) => id)).toEqual(['pilot']);
    expect(lines.map(({ shows }) => shows)).toEqual([
      'the safe road',
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('are four at the Pair too, where two of them are at the gate almost together', () => {
    const leg = buildCourse(PAIR);
    const made = new GhostRace(ENTRY_W, MODEL);
    made.start(PAIR, { leg, tuning: defaultTuning(leg, MODEL) });
    for (let frame = 0; frame < 400; frame++) made.work();
    const lines = made.rivals();
    expect(lines.map(({ id }) => id)).toEqual(['cadet', 'pilot', 'ace', 'legend']);
  });

  it('pass every mark and then the gate, and can be proven', () => {
    const made = race();
    for (const { id } of made.rivals()) {
      const ghost = made.runOf(id)!;
      const splits = ghosts.splitsOf(ghost);
      expect(splits.map(({ name }) => name).slice(0, 4)).toEqual(MARKS);
      expect(splits.at(-1)).toEqual({ name: 'Through the gate', seconds: ghosts.secondsOf(ghost) });
      expect(ghosts.resultOf(ghost, LEG).charge).toBeGreaterThan(100);
      expect(ghosts.isProven(ghost, LEG)).toBe(true);
    }
  });
});

describe('the splits of the player', () => {
  it('come once each as the charge passes them, with the gap to the ghost', () => {
    const made = race();
    const news: SplitNews[] = [];
    let frame = 0;
    fly(0.85, {}, (flight) => {
      if (frame++ % 2 === 0) news.push(...made.splits(flight));
    });
    expect(news.map(({ name }) => name).slice(0, 4)).toEqual(MARKS);
    const pilot = ghosts.splitsOf(made.runOf('pilot')!);
    for (const [i, { seconds, gaps }] of news.slice(0, 4).entries()) {
      expect(gaps).toHaveLength(1);
      expect(gaps[0]).toMatchObject({ name: 'Pilot', seconds: seconds - pilot[i]!.seconds });
    }
    begin(made);
    expect(made.splits({ charge: 0.3, seconds: 5 }).map(({ name }) => name)).toEqual([MARKS[0]]);
  });

  it('stand on the result in order, and say who was ahead at the gate', () => {
    const made = race();
    const { splits, isBest, lines } = made.finish(run);
    expect(isBest).toBe(true);
    expect(splits.map(({ name }) => name)).toEqual(ghosts.splitsOf(run).map(({ name }) => name));
    const gap = ghosts.secondsOf(run) - ghosts.secondsOf(made.runOf('pilot')!);
    // Every ghost of the list is there, on or off, for the card may name one that did not fly along.
    const { gaps } = splits.at(-1)!;
    expect(gaps.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['Cadet', 'Pilot', 'Ace', 'Legend']),
    );
    expect(gaps.find(({ name }) => name === 'Pilot')!.seconds).toBeCloseTo(gap);
    expect(lines).toHaveLength(1);
  });

  it('tell which ghosts are ahead', () => {
    const made = race();
    const at = ghosts.markAt(made.runOf('pilot')!, 25)! + 0.1;
    expect(made.ships(at)[0]!.isAhead).toBe(true);
    made.splits({ charge: 0.26, seconds: at });
    expect(made.ships(at)[0]!.isAhead).toBe(false);
  });

  it('are in a run code, which can be raced where it was flown', async () => {
    const code = ghosts.writeRunCode(run)!;
    const made = race();
    expect(await made.paste(code)).toMatchObject({ ok: true, isHere: true });
    const read = ghosts.readRunCode(code);
    expect(read.ok && ghosts.splitsOf(read.run)).toEqual(ghosts.splitsOf(run));
    // A mark that was moved is found out by flying the run again.
    const events = run.events.map((e) => (e.name === 'charge' ? { ...e, step: e.step - 9 } : e));
    expect((await made.paste(ghosts.writeRunCode({ ...run, events })!)).ok).toBe(false);
  });
});

describe('the best on this device', () => {
  const box = (): Storage => {
    const kept = new Map<string, string>();
    return {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      get length() {
        return kept.size;
      },
    } as Storage;
  };

  it('is back when the page is opened again, for the same settings only', () => {
    const storage = box();
    const open = (): GhostRace => race(deviceHome(() => storage));
    open().finish(run);
    const again = open();
    expect(again.best?.seconds).toBe(arrival(run));
    expect(again.rivals().find(({ id }) => id === 'best')).toMatchObject({ isOn: true });
    begin(again, { thrust: 150 });
    expect(again.best).toBeNull();
    begin(again);
    expect(again.best?.seconds).toBe(arrival(run));
  });

  it('stays when a new version of the map changed nothing that a ship touches, and its code can be pasted', async () => {
    const leg = buildCourse(PAIR);
    const open = (home: RunHome): GhostRace => {
      const made = new GhostRace(ENTRY_W, MODEL, home);
      made.start(PAIR, { leg, tuning: defaultTuning(leg, MODEL) });
      return made;
    };
    const maker = open(deviceHome(box));
    for (let frame = 0; frame < 400; frame++) maker.work();
    const now = maker.runOf('pilot')!;
    const old = { ...now, course: { ...now.course, version: 7, stamp: 3558002414 } };
    const home = deviceHome(box);
    home.write(runKey(PAIR, defaultTuning(leg, MODEL)), ghosts.writeRunCode(old)!);
    expect(open(home).best?.seconds).toBe(maker.rivals().find(({ id }) => id === 'pilot')!.seconds);
    expect(await open(deviceHome(box)).paste(ghosts.writeRunCode(old)!)).toMatchObject({
      ok: true,
    });
    // Any other build of that version is another map.
    const other = { ...old, course: { ...old.course, stamp: 1 } };
    expect(await open(deviceHome(box)).paste(ghosts.writeRunCode(other)!)).toMatchObject({
      ok: false,
    });
  });

  it('is replaced only by a better one, and never by practice', () => {
    const storage = box();
    const made = race(deviceHome(() => storage));
    // Later at the gate and with more light, the run is at the next star first.
    const quick = fly(1.05, {}, noStep, LINES.ace);
    expect(ghosts.secondsOf(run)).toBeGreaterThan(ghosts.secondsOf(quick));
    expect(arrival(run)).toBeLessThan(arrival(quick));
    expect(made.finish(quick).isBest).toBe(true);
    expect(made.finish(run).isBest).toBe(true);
    expect(made.finish(quick).isBest).toBe(false);
    made.finish({ ...run, rules: { ...run.rules, changed: true } });
    expect(race(deviceHome(() => storage)).best?.seconds).toBe(arrival(run));
    expect(storage).toHaveLength(1);
  });

  it('is left alone when it is damaged or by older rules', () => {
    const storage = box();
    const home = deviceHome(() => storage);
    const key = runKey(LIGHTHOUSE, settings());
    for (const code of [
      'SLING1.nothing',
      ghosts.writeRunCode({ ...run, rules: { ...run.rules, model: 1 } })!,
      ghosts.writeRunCode({ ...run, course: { ...run.course, stamp: 1 } })!,
    ]) {
      home.write(key, code);
      expect(race(home).best).toBeNull();
    }
  });

  it('lasts for the visit where the browser keeps nothing', () => {
    const home = deviceHome(() => {
      throw new Error('Refused');
    });
    expect(home.read('a')).toBeNull();
    home.write('a', 'b');
    expect(home.read('a')).toBe('b');
  });
});
