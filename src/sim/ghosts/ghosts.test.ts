import { describe, expect, it } from 'vitest';
import { acos, cos, hypot, PI, sin } from '@/core/dmath';
import { hashString, makeRng } from '@/core/prng';
import { makeLeg } from '../momentum/course';
import { carefulPilot, casualPilot, cheatingPilot, idle, type Pilot } from '../momentum/pilots';
import { clockOf, createFlight, FLIGHT_TUNING, type Flight, stepFlight } from '../momentum/step';
import type { Dir, FlightInput, FlightLeg, FlightSurface, FlightTuning } from '../momentum/types';
import { CODE_WORDS, readRunCode, VERSION, writeRunCode } from './code';
import {
  FlightRecorder,
  fitOf,
  flightHandsAt,
  isProven,
  newHands,
  probe,
  roundInput,
} from './momentum';
import { eventsBetween, handsAt, newPose, poseAt } from './player';
import { resultOf } from './race';
import { Recorder } from './recorder';
import type { GhostRun } from './types';
import { cleanName, clockAt, LIMITS, secondsOf } from './units';

const DT = 1 / 120;
/** No flight here takes longer than this, s. */
const LONG = 120;
const ENTRY_W = 0.8;
const COURSE = {
  kind: 'track',
  id: 'Hairpin-2',
  version: 3,
  options: { density: 0.75, gentle: true },
};
const PLAYER = { name: 'PG', rung: 'player', when: 1_790_000_000 } as const;
/** Quantising a position to 0.1 cu and an attitude to three decimals must stay well inside these. */
const NEAR = { cu: 0.2, degrees: 1 };

interface Flown {
  run: GhostRun;
  flight: Flight;
  leg: FlightLeg;
  tuning: FlightTuning;
  /** The ship after every step, from the start. */
  path: { at: Dir; nose: Dir; up: Dir; right: Dir }[];
  inputs: FlightInput[];
}

function fly(pilot: Pilot, leg: FlightLeg, change: Partial<FlightTuning> = {}): Flown {
  const tuning = { ...FLIGHT_TUNING, startFuel: 100, ...change };
  const flight = createFlight(leg, ENTRY_W, tuning);
  const recorder = new FlightRecorder(flight, COURSE);
  const path: Flown['path'] = [];
  const inputs: FlightInput[] = [];
  const keep = (): void => {
    const { x, y, z, nose, up, right } = flight;
    path.push({ at: [x, y, z], nose: [...nose], up: [...up], right: [...right] });
  };
  keep();
  while (flight.outcome === null && flight.seconds < LONG) {
    const input = roundInput(pilot(flight), tuning);
    stepFlight(flight, input, DT);
    const freeCam = flight.seconds > 5;
    recorder.step(input, { freeCam, lookX: 0.5, lookY: 0 });
    inputs.push(input);
    keep();
  }
  const run = recorder.finish(PLAYER);
  if (run === null) throw new Error('The flight was not recorded.');
  return { run, flight, leg, tuning, path, inputs };
}

/**
 * Hands that never rest: noise on every axis, sixty times a second as a controller reports, and every button. After a
 * minute somebody else flies the ship home, since only an ended flight is kept.
 */
function wildPilot(seed: number): Pilot {
  const rng = makeRng(seed);
  let input = idle();
  let step = 0;
  const home = carefulPilot();
  return (s) => {
    if (s.seconds > 60) return home(s);
    if (step % 2 === 0) {
      const sway = (period: number): number => 0.8 * sin(step / period) + rng.range(-0.05, 0.05);
      input = {
        ...idle(),
        pitch: sway(70),
        yaw: sway(110),
        roll: rng.chance(0.3) ? sway(30) : 0,
        thrust: Math.max(0, sway(200)),
        boost: rng.chance(0.02),
        dodge: rng.chance(0.02),
        brake: rng.chance(0.05),
      };
    }
    step += 1;
    return input;
  };
}

const degrees = (a: Readonly<Dir>, b: Readonly<Dir>): number =>
  (acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / PI;

function decoded(run: GhostRun): GhostRun {
  const result = readRunCode(writeRunCode(run)!);
  if (!result.ok) throw new Error(result.problem);
  return result.run;
}

const careful = fly(carefulPilot(), makeLeg(3));
const wild = fly(wildPilot(5), {
  ...makeLeg(4),
  rocks: [],
  mist: [{ drag: 0.75, pull: 140, fuel: 2, edge: 50, holes: [{ x: 0, y: 0, z: 0, radius: 150 }] }],
});
const flown = { careful, casual: fly(casualPilot(), makeLeg(7)), wild };

describe.each(Object.entries(flown))(
  'a recorded flight, %s',
  (_, { run, flight, path, inputs, leg, tuning }) => {
    it('comes back from its run code to the last digit', () => {
      expect(decoded(run)).toEqual(run);
    });

    it('plays within 0.2 cu and 1 degree of the flight, also between the samples', () => {
      const pose = newPose();
      const back = decoded(run);
      const worst = { cu: 0, degrees: 0, between: 0 };
      path.forEach(({ at, nose, up, right }, step) => {
        poseAt(back, step * DT, pose);
        const off = hypot(hypot(pose.x - at[0], pose.y - at[1]), pose.z - at[2]);
        worst.between = Math.max(worst.between, off);
        if (step % 4 === 0 || step === path.length - 1) {
          worst.cu = Math.max(worst.cu, off);
          worst.degrees = Math.max(
            ...[worst.degrees, degrees(pose.nose, nose), degrees(pose.up, up)],
            degrees(pose.right, right),
          );
        }
      });
      expect(worst.cu).toBeLessThan(NEAR.cu);
      expect(worst.degrees).toBeLessThan(NEAR.degrees);
      // A kick or a hit between two samples bends the path there by a little more.
      expect(worst.between).toBeLessThan(1);
    });

    it('gives back what the hands did at every step', () => {
      const hands = newHands();
      const back = decoded(run);
      inputs.forEach((input, step) => {
        flightHandsAt(back, step * DT, hands);
        const { pitch, yaw, roll, thrust, boost, dodge, brake = false } = input;
        expect(hands).toMatchObject({ pitch, yaw, roll, thrust, boost, dodge, brake, lookX: 0.5 });
      });
    });

    it('ends when the flight did, with the same rings, hits and moves', () => {
      const count = (name: string): number => run.events.filter((e) => e.name === name).length;
      expect(secondsOf(run)).toBeCloseTo(flight.seconds, 6);
      expect(count('ring')).toBe(flight.gates);
      expect(count('hit')).toBe(flight.hits);
      expect(count('dodge')).toBe(flight.dodges);
      expect(count('stall')).toBe(flight.stalls);
      expect(count('kick')).toBe(flight.boosts);
      expect(count('skim')).toBe(flight.skims);
    });

    it('is proven by flying its hands again, and not when anything in it was changed', () => {
      const today = { leg, tuning, entryW: ENTRY_W };
      expect(fitOf(run, today)).toBe('same');
      expect(isProven(decoded(run), leg)).toBe(true);
      const cheat = decoded(run);
      cheat.track[13 * 40]! += 50;
      expect(isProven(cheat, leg)).toBe(false);
    });

    it('takes under 60 kB of text a minute', () => {
      const { length } = writeRunCode(run)!;
      expect(length / (secondsOf(run) / 60)).toBeLessThan(60_000);
    });
  },
);

describe('playing a run', () => {
  const { run } = careful;

  it('stands at its start and its end outside its time', () => {
    const pose = newPose();
    expect(poseAt(run, -5, pose)).toMatchObject({ x: 0, y: 0, z: 0 });
    const { x, y, z } = careful.flight;
    poseAt(run, 1e6, pose);
    expect(hypot(hypot(pose.x - x, pose.y - y), pose.z - z)).toBeLessThan(NEAR.cu);
  });

  it('gives each event once to calls that follow on from each other, however long the frames', () => {
    const seen = [];
    const rng = makeRng(1);
    for (let from = 0; from < secondsOf(run); ) {
      const to = from + rng.range(0.001, 0.05);
      seen.push(...eventsBetween(run, from, to));
      from = to;
    }
    expect(seen).toEqual(run.events);
  });

  it('remembers which camera was on', () => {
    expect(poseAt(run, 4, newPose()).freeCam).toBe(false);
    expect(poseAt(run, 6, newPose()).freeCam).toBe(true);
  });

  it('knows how far the thrust was squeezed, and reads the first runs, which had a button for it', () => {
    const squeezed = wild.inputs.findIndex(
      ({ thrust }) => Number(thrust) > 0.3 && Number(thrust) < 0.7,
    );
    expect(squeezed).toBeGreaterThan(0);
    const hands = flightHandsAt(decoded(wild.run), squeezed * DT, newHands());
    expect(hands.thrust).toBe(wild.inputs[squeezed]!.thrust);
    const { handNames } = run;
    const old = {
      ...run,
      handNames: { axes: handNames.axes.slice(0, 1), buttons: ['thrust'] },
      handsFrom: Int32Array.of(0),
      hands: Int32Array.of(0, 1),
    };
    expect(flightHandsAt(old, 1, newHands())).toMatchObject({ thrust: 1, boost: false, roll: 0 });
    expect(roundInput({ ...idle(), thrust: true }, FLIGHT_TUNING).thrust).toBe(1);
    expect(roundInput({ ...idle(), thrust: -1 }, FLIGHT_TUNING).thrust).toBe(0);
  });

  it('shows where the ship entered the mist', () => {
    expect(wild.run.events.some((e) => e.name === 'mistIn')).toBe(true);
  });

  it('knows the way of a dodge', () => {
    const [x, y, z] = wild.run.events.find((e) => e.name === 'dodge')!.way;
    const size = hypot(hypot(x, y), z);
    expect(size).toBeGreaterThan(98);
    expect(size).toBeLessThan(102);
  });
});

describe('another game', () => {
  it('records its own sticks, buttons and events, and can be drawn while it still flies', () => {
    const ship = { ...newPose(), y: 5 };
    const recorder = new Recorder(ship, { axes: ['steer'], buttons: ['anchor'] });
    const live = { steps: 0, track: [] as number[] };
    for (let step = 1; step <= 30; step++) {
      ship.vy = 60;
      ship.y += 0.5;
      recorder.step(ship, { axes: [step / 30], buttons: [step > 10] });
      if (step === 12) recorder.event('anchored', 2);
      const now = recorder.finish(ship, careful.run)!;
      live.steps = now.steps;
      live.track = [...now.track];
      expect(Math.abs(poseAt(live, step * DT, newPose()).y - ship.y)).toBeLessThan(NEAR.cu);
    }
    const run = decoded(recorder.finish(ship, careful.run)!);
    expect(run.events).toEqual([{ step: 12, name: 'anchored', index: 2, way: [0, 0, 0] }]);
    expect(handsAt(run, 20 * DT, { axes: [], buttons: [] })).toEqual({
      axes: [Math.round((21 / 30) * 128) / 128],
      buttons: [true],
    });
  });
});

describe('a recording', () => {
  it('is no run until the flight has ended', () => {
    const flight = createFlight(makeLeg(1), ENTRY_W);
    const recorder = new FlightRecorder(flight, COURSE);
    expect(recorder.finish(PLAYER)).toBeNull();
    stepFlight(flight, idle(), DT);
    recorder.step(idle());
    expect(recorder.finish(PLAYER)).toBeNull();
  });

  it('must begin with the flight', () => {
    const flight = createFlight(makeLeg(1), ENTRY_W);
    stepFlight(flight, idle(), DT);
    expect(() => new FlightRecorder(flight, COURSE)).toThrow();
  });
});

describe('a flight over hulls', () => {
  const hull = (z: number, y: number, tilt: number): FlightSurface => ({
    ...{ x: 0, y, z, length: 600, width: 900 },
    ...{ normal: [0, cos(tilt), -sin(tilt)], along: [0, sin(tilt), cos(tilt)] },
  });
  // A level one just under the ship, and one that rises to meet it faster.
  const surfaces = [hull(200, -25, 0), hull(1100, 0, 0.45)];
  const leg: FlightLeg = { ...makeLeg(1), rocks: [], gates: [], surfaces };
  // Hands off over both, and then home, since only an ended flight is kept.
  const home = carefulPilot();
  const { run } = fly((s) => (s.z < 1500 ? idle() : home(s)), leg);

  it('has the glide and the bounce with the hull they were on, and is proven', () => {
    const landings = run.events.filter(({ name }) => /glide|bounce|hit/.test(name));
    expect(landings.slice(0, 2)).toMatchObject([
      { name: 'glide', index: 0 },
      { name: 'bounce', index: 1 },
    ]);
    expect(isProven(decoded(run), leg)).toBe(true);
  });

  it('is of another course once a hull has moved', () => {
    const moved = { ...leg, surfaces: [surfaces[0]!, hull(1101, 0, 0.45)] };
    expect(isProven(run, moved)).toBe(false);
  });
});

describe('how well an old run fits', () => {
  const { run, leg, tuning } = careful;
  const today = { leg, tuning, entryW: ENTRY_W };

  it('sees another course, other settings and another model', () => {
    const [first, ...rest] = leg.rocks;
    const moved = { ...leg, rocks: [{ ...first!, x: first!.x + 1 }, ...rest] };
    expect(fitOf(run, { ...today, leg: moved })).toBe('course');
    expect(fitOf(run, { ...today, tuning: { ...tuning, thrust: 130 } })).toBe('settings');
    expect(fitOf({ ...run, rules: { ...run.rules, model: 1 } }, today)).toBe('rules');
  });

  it('is proven with the settings it was flown with, whatever the page is set to now', () => {
    const other = fly(carefulPilot(), leg, { thrust: 130, stallCut: Number.POSITIVE_INFINITY });
    expect(fitOf(other.run, today)).toBe('settings');
    expect(isProven(decoded(other.run), leg)).toBe(true);
  });

  it('is not proven with settings that the model does not have', () => {
    const settings = decoded(run).rules.settings.filter(([name]) => name !== 'thrust');
    const forged = (extra: GhostRun['rules']['settings']): GhostRun => ({
      ...run,
      rules: { ...run.rules, settings: [...settings, ...extra] },
    });
    expect(isProven(forged([['thrust', tuning.thrust]]), leg)).toBe(true);
    expect(isProven(forged([]), leg)).toBe(false);
    expect(isProven(forged([['thrust', 'high']]), leg)).toBe(false);
    expect(isProven(forged([['constructor', 1]]), leg)).toBe(false);
  });

  it('stamps the model by how it flies', () => {
    expect(probe(FLIGHT_TUNING)).toBe(probe({ ...FLIGHT_TUNING }));
    expect(probe({ ...FLIGHT_TUNING, dodgeKick: 71 })).not.toBe(probe(FLIGHT_TUNING));
  });

  it('marks a flight whose settings changed on the way', () => {
    const own = { ...FLIGHT_TUNING };
    const near = { ...leg, destination: { ...leg.destination, x: 0, y: 0, z: 200 } };
    const flight = createFlight(near, ENTRY_W, own);
    const recorder = new FlightRecorder(flight, COURSE);
    while (flight.outcome === null) {
      stepFlight(flight, idle(), DT);
      recorder.step(idle());
      own.thrust = flight.seconds < 0.5 ? 200 : FLIGHT_TUNING.thrust;
    }
    const mixed = recorder.finish(PLAYER)!;
    expect(mixed.rules.changed).toBe(true);
    expect(isProven(mixed, near)).toBe(false);
    expect(mixed.events.at(-1)?.name).toBe('arrive');
    expect(fitOf(mixed, { ...today, leg: near, tuning: own })).toBe('settings');
  });
});

describe('a pasted run code', () => {
  const code = writeRunCode(careful.run)!;
  const problemOf = (text: string): string => {
    const result = readRunCode(text);
    return result.ok ? 'none' : result.problem;
  };
  /** A code whose check is right, whatever its body says. */
  const sealed = (body: string): string =>
    `SLING${VERSION}.${body}.${hashString(body).toString(16).padStart(8, '0')}`;

  it('may have been wrapped by a message', () => {
    expect(problemOf(` ${code.replace(/.{70}/g, '$&\n')}\n`)).toBe('none');
  });

  it('says in words what is wrong with it', () => {
    expect(problemOf(' ')).toBe('empty');
    expect(problemOf('<img src=x onerror=alert(1)>')).toBe('notACode');
    expect(problemOf(code.slice(0, -20))).toBe('damaged');
    expect(problemOf(code.replace(/^SLING\d+/, 'SLING0'))).toBe('older');
    expect(problemOf(code.replace(/^SLING\d+/, 'SLING99'))).toBe('newer');
    expect(problemOf('A'.repeat(LIMITS.text + 1))).toBe('tooLong');
    expect(problemOf(' '.repeat(10 * LIMITS.text))).toBe('tooLong');
    expect(Object.values(CODE_WORDS).every((words) => words.length > 10)).toBe(true);
  });

  it('is refused or read as a run inside the limits, however it was forged', () => {
    const body = code.split('.')[1]!;
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const rng = makeRng(9);
    const counts = { read: 0, refused: 0 };
    for (let i = 0; i < 600; i++) {
      const spoiled = [...body];
      for (let n = rng.int(1, 4); n > 0; n--) {
        // Half of them in the head, where the lengths are.
        const at = rng.chance(0.5) ? rng.int(0, 60) : rng.int(0, body.length - 1);
        spoiled[at] = rng.pick([...letters]);
      }
      if (rng.chance(0.2)) spoiled.length = 2 * rng.int(0, body.length / 2);
      const result = readRunCode(sealed(spoiled.join('')));
      if (!result.ok) {
        expect(result.problem).toBe('damaged');
        counts.refused += 1;
        continue;
      }
      counts.read += 1;
      const { run } = result;
      expect(run.steps).toBeLessThanOrEqual(LIMITS.steps);
      expect(cleanName(run.pilot.name)).toBe(run.pilot.name);
      const pose = newPose();
      for (let k = 0; k <= 20; k++) {
        poseAt(run, (secondsOf(run) * k) / 20, pose);
        expect(
          [pose.x, pose.vx, ...pose.nose, ...pose.up, ...pose.right].every(Number.isFinite),
        ).toBe(true);
        expect(Math.abs(pose.x)).toBeLessThan(2 * LIMITS.position);
      }
    }
    expect(counts.refused).toBeGreaterThan(100);
    expect(counts.read).toBeGreaterThan(10);
  });

  it('cannot carry markup or tricks in a name', () => {
    expect(cleanName('<b onclick="x">Zib</b>')).toBe('b onclick=xZib/b');
    expect(cleanName('a\u202Eb\u0000c\nd')).toBe('abcd');
    expect(cleanName(`o${'\u0335'.repeat(40)}`).length).toBe(3);
    expect(cleanName('परम ਪਰਮ Zoë 🚀')).toBe('परम ਪਰਮ Zoë 🚀');
    expect([...cleanName('🚀'.repeat(500))].length).toBeLessThanOrEqual(LIMITS.name);
    const named = { ...careful.run, pilot: { ...PLAYER, name: '<script>' } };
    expect(decoded(named).pilot.name).toBe('script');
  });
});

describe('a recorded flight that goes back to its last ring', () => {
  // It flies away from every ring until the way back is offered.
  const leg = { ...makeLeg(3), rocks: [], isSafe: true };
  const { run, flight } = fly(cheatingPilot(), leg);

  it('keeps the button and what it cost, and is proven by flying it again', () => {
    const again = decoded(run);
    expect(again).toEqual(run);
    expect(flight.returns).toBeGreaterThan(0);
    const backs = run.events.filter(({ name }) => name === 'back');
    expect(backs).toHaveLength(flight.returns);
    expect(flightHandsAt(again, (backs[0]!.step - 5) * DT, newHands()).back).toBe(true);
    expect(flightHandsAt(again, 0, newHands()).back).toBe(false);
    expect(isProven(again, leg)).toBe(true);
  });

  it('shows the clock of the flight, and plays for as long as it took', () => {
    expect(secondsOf(run)).toBeCloseTo(flight.seconds, 6);
    expect(clockAt(run)).toBeCloseTo(clockOf(flight), 6);
    expect(resultOf(run, leg).seconds).toBeCloseTo(clockOf(flight), 6);
    expect(clockAt(run, 0)).toBe(0);
    const { step } = run.events.find(({ name }) => name === 'back')!;
    expect(clockAt(run, step - 1)).toBeCloseTo((step - 1) * DT, 6);
    expect(clockAt(run, step)).toBeCloseTo(step * DT + flight.tuning.backCost, 6);
  });
});
