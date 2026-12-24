import { carefulPilot, type Pilot } from '../momentum/pilots';
import { createFlight, type Flight, stepFlight } from '../momentum/step';
import type { FlightLeg, FlightTuning } from '../momentum/types';
import { type CourseChoice, type Fit, FlightRecorder, roundInput } from './momentum';
import { isSystem } from './splits';
import type { GhostRun, Rung } from './types';
import { clockAt, LIMITS, secondsOf, UNITS } from './units';

/** Racing ghosts on a course of rings: who flies, which are on, and how a flight compares with them. */

const TUNING = {
  /**
   * The speeds that each simulated pilot tries, cu/s. The fastest clean flight of a pilot is its ghost. The
   * first in the list is flown first, because it is the one that a new player races.
   */
  rings: [
    { rung: 'pilot', name: 'Pilot', speeds: [140] },
    { rung: 'cadet', name: 'Cadet', speeds: [110] },
    { rung: 'ace', name: 'Ace', speeds: [200, 180, 220, 240] },
  ] satisfies { rung: Rung; name: string; speeds: number[] }[],
  /** A ghost faster than the one below it by less than this share is no step of a ladder, and is left out. */
  step: 0.05,
  /** At most so many at once. */
  most: 4,
};

export const MOST_GHOSTS = TUNING.most;

/** Who flies a ghost, and the ways that they try. The fastest clean one is kept. */
export interface CrewMember {
  rung: Rung;
  name: string;
  tries: readonly (() => Pilot)[];
}

/** In the order in which they fly. Each of the others is compared with the rung below it, so that one comes first. */
export type Crew = readonly CrewMember[];

const RING_CREW: Crew = TUNING.rings.map(({ rung, name, speeds }) => ({
  rung,
  name,
  tries: speeds.map((cruise) => () => carefulPilot({ cruise })),
}));

/** Whom the ghosts of a higher rung have to beat. */
const BELOW: Partial<Record<Rung, Rung>> = { ace: 'pilot', legend: 'ace' };

/** How a run went. A time says little without the rings, which a ship may fly past to arrive sooner. */
export interface RunResult {
  arrived: boolean;
  seconds: number;
  /** Rings of the course that it did not take. Bonus rings do not count. */
  missed: number;
  /** Held at the gate of a system, in hundredths of what opens it. */
  charge?: number;
}

export function resultOf(run: Readonly<GhostRun>, leg: Readonly<FlightLeg>): RunResult {
  const { gates } = leg;
  const taken = new Set<number>();
  for (const { name, index } of run.events) if (name === 'ring') taken.add(index);
  const arrival = run.events.find(({ name }) => name === 'arrive');
  return {
    arrived: arrival !== undefined,
    seconds: clockAt(run),
    missed: gates.filter(({ isBonus }, i) => !isBonus && !taken.has(i)).length,
    ...(arrival && isSystem(leg) ? { charge: arrival.index } : {}),
  };
}

/** Arriving comes first, then the rings, then the time. */
export function isBetter(a: Readonly<RunResult>, b: Readonly<RunResult>): boolean {
  if (a.arrived !== b.arrived) return a.arrived;
  if (a.missed !== b.missed) return a.missed < b.missed;
  return a.seconds < b.seconds;
}

/**
 * Flies the simulated ghosts of a course a little at a time, so that the page never waits for them. Call `work`
 * once a frame until `isDone`; each ghost is in `runs` as soon as it is ready.
 */
export class GhostMaker {
  readonly runs: GhostRun[] = [];
  private readonly jobs: { rung: Rung; name: string; hire: () => Pilot }[];
  private now: { flight: Flight; pilot: Pilot; recorder: FlightRecorder } | null = null;

  constructor(
    private readonly leg: FlightLeg,
    private readonly course: Readonly<CourseChoice>,
    private readonly tuning: Readonly<FlightTuning>,
    private readonly entryW: number,
    private readonly crew = RING_CREW,
  ) {
    this.jobs = crew.flatMap(({ rung, name, tries }) =>
      tries.map((hire) => ({ rung, name, hire })),
    );
  }

  get isDone(): boolean {
    return this.jobs.length === 0;
  }

  /** Flies on by so many steps of the model. 60 of them, half a second of flight, take
   * 1 to 5 ms. */
  work(steps: number): void {
    for (let left = steps; left > 0 && this.jobs.length > 0; left--) {
      this.now ??= this.takeOff(this.jobs[0]!.hire);
      const { flight, pilot, recorder } = this.now;
      const input = roundInput(pilot(flight), flight.tuning);
      stepFlight(flight, input, 1 / UNITS.stepsPerSecond);
      recorder.step(input);
      if (flight.outcome !== null) this.land(recorder);
      else if (this.isTooSlow(flight)) this.next();
    }
  }

  private takeOff(hire: () => Pilot): NonNullable<typeof this.now> {
    const flight = createFlight(this.leg, this.entryW, { ...this.tuning });
    const recorder = new FlightRecorder(flight, this.course);
    return { flight, pilot: hire(), recorder };
  }

  /** It can no longer be faster than this pilot's best so far, or than the ladder asks for, or it never arrives. */
  private isTooSlow({ seconds }: Flight): boolean {
    if (seconds * UNITS.stepsPerSecond >= LIMITS.steps) return true;
    const { rung } = this.jobs[0]!;
    const own = this.runs.find((run) => run.pilot.rung === rung);
    if (own) return seconds >= secondsOf(own);
    // Lines that a map has for its crew are drawn a step apart, on the clock that counts there.
    if (this.crew !== RING_CREW) return false;
    const below = this.runs.find((run) => run.pilot.rung === BELOW[rung]);
    return below !== undefined && seconds >= secondsOf(below) * (1 - TUNING.step);
  }

  private land(recorder: FlightRecorder): void {
    const { rung, name } = this.jobs[0]!;
    const run = recorder.finish({ name, rung, when: 0 });
    this.next();
    if (run === null) return;
    const { arrived, missed } = resultOf(run, this.leg);
    if (!arrived || missed > 0) return;
    const own = this.runs.findIndex((other) => other.pilot.rung === rung);
    if (own >= 0) this.runs[own] = run;
    else this.runs.push(run);
  }

  private next(): void {
    this.jobs.shift();
    this.now = null;
  }
}

/** A line of the list of ghosts. */
export interface Rival {
  id: string;
  /** `best` and `last` are the player's own, `pasted` came as a run code. */
  from: 'simulated' | 'best' | 'last' | 'pasted';
  run: GhostRun;
  result: RunResult;
  fit: Fit;
}

/** Flown to the end on this course, by today's rules, with settings that stayed put. Any other is to watch only. */
export const canRace = ({ run, result, fit }: Readonly<Rival>): boolean =>
  result.arrived && !run.rules.changed && (fit === 'same' || fit === 'settings');

/**
 * Which are on until the player chooses: their best, or the Pilot before there is one, and the slowest
 * simulated ghost that still beats their best.
 */
export function defaultRivals(rivals: readonly Rival[]): string[] {
  const racing = rivals.filter(canRace);
  const best = racing.find(({ from }) => from === 'best');
  const simulated = racing
    .filter(({ from }) => from === 'simulated')
    .sort((a, b) => b.result.seconds - a.result.seconds);
  if (!best) {
    const first = simulated.find(({ run }) => run.pilot.rung === 'pilot') ?? simulated[0];
    return first ? [first.id] : [];
  }
  const ahead = simulated.find(({ result }) => isBetter(result, best.result));
  return ahead ? [best.id, ahead.id] : [best.id];
}

/**
 * Seconds on the clock that the player is behind a ghost at a ring just taken, below 0 when ahead. Null when the ghost never
 * took that ring.
 */
export function gapAt(run: Readonly<GhostRun>, ring: number, seconds: number): number | null {
  const taken = run.events.find(({ name, index }) => name === 'ring' && index === ring);
  return taken ? seconds - clockAt(run, taken.step) : null;
}

const tenths = (seconds: number): string => Math.abs(seconds).toFixed(1);

export const gapText = (gap: number): string => {
  const text = tenths(gap);
  return text === '0.0' ? 'level' : `${gap > 0 ? '+' : '\u2212'}${text} s`;
};

const ringsText = (count: number): string => (count === 1 ? '1 ring' : `${count} rings`);

/** How the player's flight compares with a ghost's, in words. `name` is shown as text, never as HTML. */
export function versusText(
  mine: Readonly<RunResult>,
  theirs: Readonly<RunResult>,
  name: string,
): string {
  const text = compare(mine, theirs, name);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function compare(mine: Readonly<RunResult>, theirs: Readonly<RunResult>, name: string): string {
  if (!mine.arrived) return `${name} arrived in ${theirs.seconds.toFixed(1)} s.`;
  const gap = mine.seconds - theirs.seconds;
  const more = mine.missed - theirs.missed;
  if (more > 0) {
    const missed = `you missed ${ringsText(more)}${theirs.missed > 0 ? ' more' : ''}`;
    return gap < 0
      ? `You arrived ${tenths(gap)} s before ${name}, but ${missed}.`
      : `${name} beat you by ${tenths(gap)} s, and ${missed}.`;
  }
  if (more < 0)
    return `You beat ${name}, who missed ${ringsText(-more)}${mine.missed > 0 ? ' more' : ''}.`;
  if (tenths(gap) === '0.0') return `You and ${name} arrived together.`;
  return gap < 0
    ? `You beat ${name} by ${tenths(gap)} s.`
    : `${name} beat you by ${tenths(gap)} s.`;
}
