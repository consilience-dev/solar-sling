import { TICK_HZ } from '@/contracts/units';
import type { GhostRun, Setting, Track, Vec } from './types';

/** Changing any of these changes what a run code means: raise `VERSION` in `code.ts` with it. */
export const UNITS = {
  /** Steps of the model in a second, and in a sample of the track: 30 samples a second. */
  stepsPerSecond: TICK_HZ,
  stepsPerSample: 4,
  /** Parts of one cu, of one cu/s, of a unit vector and of a stick held right over. */
  position: 10,
  speed: 2,
  direction: 1000,
  way: 100,
  stick: 128,
};

export const LIMITS = {
  /** 5 minutes. Nothing ends a flight but its pilot, so a longer one is flown but not kept. */
  steps: 300 * UNITS.stepsPerSecond,
  /** Characters of a run code. A minute of flight takes under 60,000. */
  text: 300_000,
  /** cu, and cu/s. */
  position: 100_000,
  speed: 5_000,
  events: 4_000,
  index: 65_535,
  name: 24,
  settings: 100,
  axes: 16,
  buttons: 16,
  /** Different names among the events of a run. */
  eventNames: 64,
  /** Characters of a setting's name or value. */
  word: 32,
  density: 1_000,
};

export const STRIDE = 13;
export const FLAGS = { thrusting: 1, stalled: 2, freeCam: 4 };
export const ALL_FLAGS = 7;

/** One at the start, one every few steps, and one at the end. */
export const samplesIn = (steps: number): number => Math.ceil(steps / UNITS.stepsPerSample) + 1;

/** How long a run takes to play. */
export const secondsOf = (run: Readonly<Track>): number => run.steps / UNITS.stepsPerSecond;

/** What the clock of a run showed at a step: the time flown, and what going back to a ring had cost by then. */
export function clockAt(run: Readonly<GhostRun>, step = run.steps): number {
  const returns = run.events.filter((e) => e.name === 'back' && e.step <= step).length;
  const flown = step / UNITS.stepsPerSecond;
  if (returns === 0) return flown;
  const cost = run.rules.settings.find(([name]) => name === 'backCost')?.[1];
  return flown + returns * Number(cost ?? 0);
}

/** To the nearest whole number of units, never -0, and 0 for what is not a number. */
export const whole = (value: number, units: number): number => Math.round(value * units) || 0;

export const roundStick = (value: number): number =>
  whole(Math.min(1, Math.max(-1, value)), UNITS.stick) / UNITS.stick;

const NAME = /^[a-z][A-Za-z]{0,31}$/;
export const isName = (text: string): boolean => NAME.test(text);

const ID = /^[A-Za-z0-9-]{1,32}$/;
export const isId = (text: string): boolean => ID.test(text);

export const copySettings = (settings: readonly Setting[]): Setting[] =>
  settings.map(([name, value]) => [name, value]);

/** Is it a unit vector, but for the rounding? */
export function isUnit([x, y, z]: Readonly<Vec>, units: number, slack: number): boolean {
  const size = Math.sqrt(x * x + y * y + z * z) / units;
  return size > 1 - slack && size < 1 + slack;
}

const FORBIDDEN = /[^\p{L}\p{M}\p{N}\p{P}\p{S} ]|[<>&"'`]/gu;
const PILED_MARKS = /(\p{M}{2})\p{M}+/gu;

/** A name fit to show: no markup, no control or direction characters, no towers of accents, and short. */
export function cleanName(name: string): string {
  const plain = name
    .slice(0, LIMITS.name * 4)
    .normalize('NFC')
    .replace(FORBIDDEN, '')
    .replace(PILED_MARKS, '$1')
    .replace(/ +/g, ' ')
    .trim();
  return [...plain].slice(0, LIMITS.name).join('').trim();
}
