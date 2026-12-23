import { hashString } from '@/core/prng';
import type {
  GhostCourse,
  GhostEvent,
  GhostPilot,
  GhostRules,
  GhostRun,
  HandNames,
  Setting,
  Vec,
} from './types';
import { RUNGS } from './types';
import {
  ALL_FLAGS,
  cleanName,
  isId,
  isName,
  isUnit,
  LIMITS,
  STRIDE,
  samplesIn,
  UNITS,
} from './units';

/**
 * A run code: one line of text that holds a whole run, `SLING1.<body>.<check>`.
 *
 * A code may come from anybody. It is only ever read as numbers: nothing in it is run, used as a key or
 * trusted to say how much memory to take. Whatever does not fit the limits is refused as a whole.
 *
 * The body is a row of half bytes, three to two characters. A number is written three bits at a time with a
 * fourth that says whether more follow. Most numbers are how far the flight was from the obvious guess, so most
 * take a single half byte.
 */

/** Raise it when the layout or `UNITS` change. A code of another version is refused with words that say so. */
export const VERSION = 1;

export type CodeProblem = 'empty' | 'notACode' | 'tooLong' | 'damaged' | 'older' | 'newer';
export type CodeResult = { ok: true; run: GhostRun } | { ok: false; problem: CodeProblem };

/** What to tell the player. */
export const CODE_WORDS: Readonly<Record<CodeProblem, string>> = {
  empty: 'Paste a run code first.',
  notACode: 'This is not a run code. A run code starts with SLING.',
  tooLong: 'This is too long to be a run code.',
  damaged: 'This run code is damaged or incomplete. Copy the whole code and try again.',
  older: 'This run code comes from an older version of the game and can no longer be played.',
  newer: 'This run code comes from a newer version of the game. Reload the page and try again.',
};

const TUNING = {
  /** How far a direction may be from a unit vector, and the roof from square to the nose. */
  directionSlack: 0.02,
  /** Half bytes that one number may take: 30 bits. */
  longest: 10,
  /** The fewest half bytes that a sample, a change of hands and an event take. */
  leastSample: STRIDE,
  leastHands: 3,
  leastEvent: 4,
};

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const FORM = /^SLING(\d{1,6})\.([\w-]*)\.([0-9a-f]{8})$/;
const START = /^SLING(\d{1,6})\./;

const checkOf = (body: string): string => hashString(body).toString(16).padStart(8, '0');

/** Null for a run that makes too long a code. No flight of a normal length does. */
export function writeRunCode(run: Readonly<GhostRun>): string | null {
  const out = new Writer();
  writeHead(out, run);
  writeTrack(out, run);
  writeHands(out, run);
  writeEvents(out, run);
  const body = out.text();
  const code = `SLING${VERSION}.${body}.${checkOf(body)}`;
  return code.length <= LIMITS.text ? code : null;
}

/** Reads what somebody pasted. Spaces and line breaks that a message put into it do no harm. */
export function readRunCode(text: string): CodeResult {
  const no = (problem: CodeProblem): CodeResult => ({ ok: false, problem });
  // Before anything else looks at it.
  if (text.length > LIMITS.text * 1.1) return no('tooLong');
  const code = text.replace(/\s+/g, '');
  if (code === '') return no('empty');
  if (code.length > LIMITS.text) return no('tooLong');
  const version = Number(START.exec(code)?.[1] ?? Number.NaN);
  if (Number.isNaN(version)) return no('notACode');
  if (version !== VERSION) return no(version < VERSION ? 'older' : 'newer');
  const [, , body, check] = FORM.exec(code) ?? [];
  if (body === undefined || checkOf(body) !== check) return no('damaged');
  try {
    const from = new Reader(body);
    const { pilot, course, rules, steps } = readHead(from);
    const track = readTrack(from, steps);
    const handNames = readHandNames(from);
    const hands = readHands(from, steps, handNames);
    const events = readEvents(from, steps);
    from.end();
    return { ok: true, run: { pilot, course, rules, steps, track, handNames, ...hands, events } };
  } catch (error) {
    if (error instanceof Damaged) return no('damaged');
    throw error;
  }
}

function writeHead(out: Writer, { pilot, course, rules, steps }: Readonly<GhostRun>): void {
  const letters = [...cleanName(pilot.name)];
  out.count(letters.length);
  for (const letter of letters) out.count(letter.codePointAt(0)!);
  out.count(RUNGS.indexOf(pilot.rung));
  out.word(pilot.when);
  out.ascii(course.kind);
  out.ascii(course.id);
  out.count(course.version);
  writeSettings(out, course.options);
  out.word(course.stamp);
  out.count(rules.version);
  out.word(rules.model);
  out.count(rules.changed ? 1 : 0);
  writeSettings(out, rules.settings);
  out.count(steps);
}

function readHead(from: Reader): Pick<GhostRun, 'pilot' | 'course' | 'rules' | 'steps'> {
  let name = '';
  for (let left = from.count(0, LIMITS.name); left > 0; left--) {
    name += String.fromCodePoint(from.count(0, 0x10ffff));
  }
  const pilot: GhostPilot = {
    name: cleanName(name),
    rung: RUNGS[from.count(0, RUNGS.length - 1)]!,
    when: from.word(),
  };
  const course: GhostCourse = {
    kind: from.name(),
    id: from.id(),
    version: from.count(0, LIMITS.index),
    options: readSettings(from),
    stamp: from.word(),
  };
  const rules: GhostRules = {
    version: from.count(0, LIMITS.index),
    model: from.word(),
    changed: from.count(0, 1) === 1,
    settings: readSettings(from),
  };
  return { pilot, course, rules, steps: from.count(1, LIMITS.steps) };
}

const NUMBER = /^-?(?:\d+(?:\.\d+)?(?:e[+-]\d+)?|Infinity)$/;

function writeSettings(out: Writer, settings: readonly Setting[]): void {
  out.count(settings.length);
  for (const [name, value] of settings) {
    out.ascii(name);
    out.ascii(String(value));
  }
}

/** Pairs, never an object: a name from a stranger is not used as a key here. */
function readSettings(from: Reader): Setting[] {
  const settings: Setting[] = [];
  for (let left = from.count(0, LIMITS.settings); left > 0; left--) {
    const name = from.name();
    const value = from.ascii();
    if (value === 'true' || value === 'false') settings.push([name, value === 'true']);
    else if (NUMBER.test(value)) settings.push([name, Number(value)]);
    else if (isName(value)) settings.push([name, value]);
    else throw new Damaged();
  }
  return settings;
}

/**
 * The guess for one number of a sample, from the samples before it: the ship flies on with the mean of its
 * velocities, keeps its velocity, and goes on turning as it did. The velocity is read before the position.
 */
function guess(track: Int32Array, sample: number, i: number): number {
  if (sample === 0) return 0;
  const now = sample * STRIDE + i;
  const last = track[now - STRIDE]!;
  if (i < 3) {
    const speeds = track[now - STRIDE + 3]! + track[now + 3]!;
    const { position, speed, stepsPerSample, stepsPerSecond } = UNITS;
    const scale = (position * stepsPerSample) / (2 * speed * stepsPerSecond);
    return last + Math.round(speeds * scale);
  }
  if (i < 6 || sample === 1) return last;
  return 2 * last - track[now - 2 * STRIDE]!;
}

/** Velocity, position, nose, up. The flags follow as they are. */
const ORDER = [3, 4, 5, 0, 1, 2, 6, 7, 8, 9, 10, 11];
const MOST = [
  ...new Array<number>(3).fill(LIMITS.position * UNITS.position),
  ...new Array<number>(3).fill(LIMITS.speed * UNITS.speed),
  ...new Array<number>(6).fill(UNITS.direction),
];

function writeTrack(out: Writer, { track, steps }: Readonly<GhostRun>): void {
  for (let sample = 0; sample < samplesIn(steps); sample++) {
    const at = sample * STRIDE;
    for (const i of ORDER) out.signed(track[at + i]! - guess(track, sample, i));
    out.count(track[at + STRIDE - 1]!);
  }
}

function readTrack(from: Reader, steps: number): Int32Array {
  const samples = samplesIn(steps);
  from.expect(samples, TUNING.leastSample);
  const track = new Int32Array(samples * STRIDE);
  const vec = (at: number): Vec => [track[at]!, track[at + 1]!, track[at + 2]!];
  for (let sample = 0; sample < samples; sample++) {
    const at = sample * STRIDE;
    for (const i of ORDER) track[at + i] = from.signed(guess(track, sample, i), MOST[i]!);
    track[at + STRIDE - 1] = from.count(0, ALL_FLAGS);
    const nose = vec(at + 6);
    const up = vec(at + 9);
    const { direction } = UNITS;
    const lean = nose[0] * up[0] + nose[1] * up[1] + nose[2] * up[2];
    const slack = TUNING.directionSlack;
    if (!isUnit(nose, direction, slack) || !isUnit(up, direction, slack)) throw new Damaged();
    if (Math.abs(lean) > slack * direction * direction) throw new Damaged();
  }
  return track;
}

function writeHands(out: Writer, { handNames, handsFrom, hands }: Readonly<GhostRun>): void {
  for (const names of [handNames.axes, handNames.buttons]) {
    out.count(names.length);
    for (const name of names) out.ascii(name);
  }
  const axes = handNames.axes.length;
  const stride = axes + 1;
  out.count(handsFrom.length);
  handsFrom.forEach((step, entry) => {
    const at = entry * stride;
    const before = (i: number): number => (entry === 0 ? 0 : hands[at - stride + i]!);
    out.count(entry === 0 ? 0 : step - handsFrom[entry - 1]!);
    // Which axes moved, then by how much.
    let moved = 0;
    for (let i = 0; i < axes; i++) if (hands[at + i] !== before(i)) moved |= 1 << i;
    out.count(moved);
    for (let i = 0; i < axes; i++) if (moved & (1 << i)) out.signed(hands[at + i]! - before(i));
    out.count(hands[at + axes]!);
  });
}

function readHandNames(from: Reader): HandNames {
  const names = (most: number): string[] =>
    Array.from({ length: from.count(0, most) }, () => from.name());
  return { axes: names(LIMITS.axes), buttons: names(LIMITS.buttons) };
}

function readHands(
  from: Reader,
  steps: number,
  names: Readonly<HandNames>,
): Pick<GhostRun, 'handsFrom' | 'hands'> {
  const axes = names.axes.length;
  const stride = axes + 1;
  const entries = from.count(1, steps);
  from.expect(entries, TUNING.leastHands);
  const handsFrom = new Int32Array(entries);
  const hands = new Int32Array(entries * stride);
  for (let entry = 0; entry < entries; entry++) {
    const at = entry * stride;
    if (entry === 0) from.count(0, 0);
    else {
      const last = handsFrom[entry - 1]!;
      handsFrom[entry] = last + from.count(1, steps - 1 - last);
    }
    const moved = from.count(0, (1 << axes) - 1);
    for (let i = 0; i < axes; i++) {
      const before = entry === 0 ? 0 : hands[at - stride + i]!;
      hands[at + i] = moved & (1 << i) ? from.signed(before, UNITS.stick) : before;
    }
    hands[at + axes] = from.count(0, (1 << names.buttons.length) - 1);
  }
  return { handsFrom, hands };
}

/** The names once, and then each event with the place of its name among them. */
function writeEvents(out: Writer, { events }: Readonly<GhostRun>): void {
  const names = [...new Set(events.map(({ name }) => name))];
  out.count(names.length);
  for (const name of names) out.ascii(name);
  out.count(events.length);
  let last = 0;
  for (const { step, name, index, way } of events) {
    const isAimed = way.some((part) => part !== 0);
    out.count(step - last);
    out.count(names.indexOf(name));
    out.count(index);
    out.count(isAimed ? 1 : 0);
    if (isAimed) for (const part of way) out.signed(part);
    last = step;
  }
}

function readEvents(from: Reader, steps: number): GhostEvent[] {
  const names = Array.from({ length: from.count(0, LIMITS.eventNames) }, () => from.name());
  const count = from.count(0, LIMITS.events);
  from.expect(count, TUNING.leastEvent);
  const events: GhostEvent[] = [];
  let step = 0;
  for (let i = 0; i < count; i++) {
    step += from.count(0, steps - step);
    const name = names[from.count(0, names.length - 1)]!;
    const index = from.count(0, LIMITS.index);
    const way: Vec = [0, 0, 0];
    if (from.count(0, 1) === 1) {
      for (let axis = 0; axis < 3; axis++) way[axis] = from.signed(0, UNITS.way);
      if (!isUnit(way, UNITS.way, TUNING.directionSlack)) throw new Damaged();
    }
    events.push({ step, name, index, way });
  }
  return events;
}

class Damaged extends Error {}

class Writer {
  private readonly halves: number[] = [];

  /** 0 or more. */
  count(value: number): void {
    let left = value;
    while (left > 7) {
      this.halves.push(8 | (left & 7));
      left >>>= 3;
    }
    this.halves.push(left);
  }

  /** Small numbers of either sign come first: 0, -1, 1, -2, 2. */
  signed(value: number): void {
    this.count(value < 0 ? -2 * value - 1 : 2 * value);
  }

  /** A short word of plain letters and digits. */
  ascii(text: string): void {
    this.count(text.length);
    for (let i = 0; i < text.length; i++) this.count(text.charCodeAt(i));
  }

  /** 32 bits, always as long. */
  word(value: number): void {
    for (let shift = 28; shift >= 0; shift -= 4) this.halves.push((value >>> shift) & 15);
  }

  text(): string {
    const { halves } = this;
    const parts: string[] = [];
    for (let i = 0; i < halves.length; i += 3) {
      const bits = (halves[i]! << 8) | ((halves[i + 1] ?? 0) << 4) | (halves[i + 2] ?? 0);
      parts.push(LETTERS[bits >> 6]! + LETTERS[bits & 63]!);
    }
    return parts.join('');
  }
}

const VALUES = new Map([...LETTERS].map((letter, i) => [letter, i]));

/** Gives numbers back, and throws `Damaged` for any that is missing, too long or out of its range. */
class Reader {
  private at = 0;
  private readonly halves: Uint8Array;

  constructor(body: string) {
    if (body.length % 2 !== 0) throw new Damaged();
    this.halves = new Uint8Array((body.length / 2) * 3);
    for (let i = 0, h = 0; i < body.length; i += 2) {
      const bits = (VALUES.get(body[i]!)! << 6) | VALUES.get(body[i + 1]!)!;
      this.halves[h++] = bits >> 8;
      this.halves[h++] = (bits >> 4) & 15;
      this.halves[h++] = bits & 15;
    }
  }

  /** So many things that take at least so much must still fit, before any room is made for them. */
  expect(things: number, least: number): void {
    if (things * least > this.halves.length - this.at) throw new Damaged();
  }

  count(from: number, to: number): number {
    const value = this.number();
    if (value < from || value > to) throw new Damaged();
    return value;
  }

  /** A guess and how far it was off. */
  signed(guess: number, most: number): number {
    const off = this.number();
    const value = guess + (off % 2 === 1 ? -(off + 1) / 2 : off / 2);
    if (value < -most || value > most) throw new Damaged();
    return value;
  }

  name(): string {
    const text = this.ascii();
    if (!isName(text)) throw new Damaged();
    return text;
  }

  id(): string {
    const text = this.ascii();
    if (!isId(text)) throw new Damaged();
    return text;
  }

  ascii(): string {
    let text = '';
    for (let left = this.count(1, LIMITS.word); left > 0; left--) {
      text += String.fromCharCode(this.count(33, 126));
    }
    return text;
  }

  word(): number {
    let value = 0;
    for (let i = 0; i < 8; i++) value = value * 16 + this.next();
    return value;
  }

  /** Nothing is left but what fills up the last characters. */
  end(): void {
    if (this.halves.length - this.at > 2) throw new Damaged();
    while (this.at < this.halves.length) if (this.next() !== 0) throw new Damaged();
  }

  private next(): number {
    if (this.at >= this.halves.length) throw new Damaged();
    return this.halves[this.at++]!;
  }

  private number(): number {
    let value = 0;
    let unit = 1;
    for (let i = 0; i < TUNING.longest; i++) {
      const half = this.next();
      value += (half & 7) * unit;
      if (half < 8) return value;
      unit *= 8;
    }
    throw new Damaged();
  }
}
