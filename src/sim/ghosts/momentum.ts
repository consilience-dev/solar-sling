import { hashString } from '@/core/prng';
import { asksOf } from '../map/gate';
import { idle } from '../momentum/pilots';
import {
  createFlight,
  FLIGHT_TUNING,
  type Flight,
  RULES_VERSION,
  stepFlight,
} from '../momentum/step';
import type { FlightEvent, FlightInput, FlightLeg, FlightTuning } from '../momentum/types';
import { handsAt, handsOn } from './player';
import { Recorder } from './recorder';
import { chargeOf, marksBetween } from './splits';
import type { GhostPilot, GhostRun, GhostShip, HandNames, Held, Setting, Vec } from './types';
import { FLAGS, isId, isName, roundStick, STRIDE, UNITS } from './units';

/** Where ghosts meet the momentum flight. When its events, input or rules change, this file follows. */

const DT = 1 / UNITS.stepsPerSecond;

/** What a ghost of this flight shows, and what `GhostEvent.name` can be. Skip a name that is not in here. */
export type Move =
  | 'kick'
  | 'dodge'
  | 'stall'
  | 'skim'
  | 'glide'
  | 'bounce'
  | 'mistIn'
  | 'mistOut'
  | 'ring'
  | 'back'
  | 'charge'
  | 'hit'
  | 'chain'
  | 'chainLost'
  | 'arrive'
  | 'wreck';

/** The hands of this flight. Old runs may lack what was added since, which then reads as let go. */
export interface FlightHands {
  pitch: number;
  yaw: number;
  roll: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  /** The stick that turns the camera. */
  lookX: number;
  lookY: number;
  /** 0 to 1, how far it is squeezed. */
  thrust: number;
  reverse: number;
  boost: boolean;
  dodge: boolean;
  brake: boolean;
  /** The gravity drive flies in place of the rocket. */
  drive: boolean;
  drift: boolean;
  sling: boolean;
  back: boolean;
}
const AXES = [
  'pitch',
  'yaw',
  'roll',
  'dirX',
  'dirY',
  'dirZ',
  'lookX',
  'lookY',
  'thrust',
  'reverse',
] as const;
const BUTTONS = ['boost', 'dodge', 'brake', 'drive', 'drift', 'sling', 'back'] as const;
const NAMES: HandNames = { axes: [...AXES], buttons: [...BUTTONS] };

/** The camera of the pilot. It is not part of the flight, but watching a ghost needs it. */
export interface PilotView {
  freeCam: boolean;
  lookX: number;
  lookY: number;
}

/** How the page built the course, all of it: the same `kind`, `id`, `version` and `options` build it again. */
export interface CourseChoice {
  kind: string;
  id: string;
  version: number;
  options: Readonly<Record<string, number | boolean>>;
}

/**
 * The input as a recording keeps it. Fly the ship with this, so that the recorded hands, flown again, give the
 * same flight. A step is 1/128 of the stick, as fine as a controller reports it.
 */
export function roundInput(
  input: Readonly<FlightInput>,
  tuning: Readonly<FlightTuning>,
): FlightInput {
  // A rocket that dodges along its own axes never looks at the direction on the screen.
  const isAimed = input.engine === 'drive' || tuning.dodgeFrame === 'screen';
  return {
    ...input,
    pitch: roundStick(input.pitch),
    yaw: roundStick(input.yaw),
    roll: roundStick(input.roll),
    thrust: Math.max(0, roundStick(Number(input.thrust))),
    dirX: isAimed ? roundStick(input.dirX) : 0,
    dirY: isAimed ? roundStick(input.dirY) : 0,
    dirZ: isAimed ? roundStick(input.dirZ ?? 0) : 0,
  };
}

/** Records one flight. Make it before the first step, call `step` after each, and `finish` once it has ended. */
export class FlightRecorder {
  private readonly recorder: Recorder;
  private settings: Setting[] = [];
  private changed = false;
  private freeCam = false;
  private charge: number;

  constructor(
    private readonly flight: Readonly<Flight>,
    private readonly course: Readonly<CourseChoice>,
    view?: Readonly<PilotView>,
  ) {
    if (!isName(course.kind) || !isId(course.id)) throw new Error('Not a name for a course.');
    if (flight.seconds > 0) throw new Error('A recording begins before the first step.');
    this.freeCam = view?.freeCam ?? false;
    this.recorder = new Recorder(this.ship(), NAMES);
    this.charge = flight.charge;
  }

  /** `input` is what `stepFlight` was just given, from `roundInput`. */
  step(input: Readonly<FlightInput>, view?: Readonly<PilotView>): void {
    this.freeCam = view?.freeCam ?? false;
    const { tuning, entryW } = this.flight;
    // Taken with the first step, because a page may still set the ship up before it.
    if (this.settings.length === 0) this.settings = settingsOf(tuning, entryW);
    else this.changed ||= !isSetTo(tuning, this.settings);
    this.recorder.step(this.ship(), heldIn(input, view));
    const { charge } = this.flight;
    for (const mark of marksBetween(this.charge, charge, asksOf(this.flight.leg)))
      this.recorder.event('charge', mark);
    this.charge = charge;
    for (const event of this.flight.events) this.note(event);
  }

  /** Null while the flight goes on. */
  finish(pilot: Readonly<GhostPilot>): GhostRun | null {
    if (this.flight.outcome === null) return null;
    const { settings, changed } = this;
    const { kind, id, version, options } = this.course;
    return this.recorder.finish(this.ship(), {
      pilot,
      course: {
        kind,
        id,
        version,
        options: Object.entries(options),
        stamp: courseStamp(this.flight.leg),
      },
      rules: { version: RULES_VERSION, model: modelStamp(), settings, changed },
    });
  }

  private ship(): GhostShip {
    const { x, y, z, vx, vy, vz, nose, up, thrusting, stall } = this.flight;
    const { freeCam } = this;
    return { x, y, z, vx, vy, vz, nose, up, thrusting, stalled: stall > 0, freeCam };
  }

  private note({ type, index = 0, surface, x = 0, y = 0, z = 0, chain }: FlightEvent): void {
    const say = (move: Move, which = 0, way: Vec = [0, 0, 0]): void =>
      this.recorder.event(move, which, way);
    if (type === 'boost') say('kick', 0, [x, y, z]);
    else if (type === 'dodge') say('dodge', 0, [x, y, z]);
    else if (type === 'stall') say('stall');
    else if (type === 'gate') say('ring', index);
    else if (type === 'skim' || type === 'mistIn' || type === 'mistOut') say(type, index);
    else if (type === 'glide' || type === 'bounce') say(type, surface);
    else if (type === 'hit') say('hit', surface ?? index);
    else if (type === 'chainGrow') say('chain', chain);
    else if (type === 'chainBreak') say('chainLost', chain);
    else if (type === 'back') say('back');
    else if (type === 'arrive') say('arrive', chargeOf(this.flight));
    else if (type === 'wreck') say('wreck');
  }
}

function heldIn(input: Readonly<FlightInput>, view?: Readonly<PilotView>): Held {
  const {
    pitch,
    yaw,
    roll,
    dirX,
    dirY,
    dirZ = 0,
    thrust,
    reverse = 0,
    boost,
    dodge,
    brake = false,
    drift = false,
    sling = false,
    back = false,
    engine,
  } = input;
  const { lookX, lookY } = view ?? { lookX: 0, lookY: 0 };
  return {
    axes: [pitch, yaw, roll, dirX, dirY, dirZ, lookX, lookY, Number(thrust), Number(reverse)],
    buttons: [boost, dodge, brake, engine === 'drive', drift, sling, back],
  };
}

export const newHands = (): FlightHands => ({
  pitch: 0,
  yaw: 0,
  roll: 0,
  dirX: 0,
  dirY: 0,
  dirZ: 0,
  lookX: 0,
  lookY: 0,
  thrust: 0,
  reverse: 0,
  boost: false,
  dodge: false,
  brake: false,
  drive: false,
  drift: false,
  sling: false,
  back: false,
});

/** What the pilot held at a moment, to light up the controls with. `out` is filled and returned. */
export function flightHandsAt(
  run: Readonly<GhostRun>,
  seconds: number,
  out: FlightHands,
): FlightHands {
  return named(run, handsAt(run, seconds, { axes: [], buttons: [] }), out);
}

function named({ handNames }: Readonly<GhostRun>, held: Held, out: FlightHands): FlightHands {
  for (const axis of AXES) out[axis] = held.axes[handNames.axes.indexOf(axis)] ?? 0;
  for (const button of BUTTONS) {
    out[button] = held.buttons[handNames.buttons.indexOf(button)] ?? false;
  }
  // The first runs have it as a button.
  if (held.buttons[handNames.buttons.indexOf('thrust')]) out.thrust = 1;
  return out;
}

/** Two courses with the same stamp have every ring and rock in the same place. */
export const courseStamp = (leg: Readonly<FlightLeg>): number => hashString(JSON.stringify(leg));

/** Everything the model was set to, by name, with the speed of the stream at the start. */
function settingsOf(tuning: Readonly<FlightTuning>, entryW: number): Setting[] {
  const settings: Setting[] = Object.entries(tuning);
  return [...settings, ['entryW', entryW]];
}

const isSetTo = (tuning: Readonly<FlightTuning>, settings: readonly Setting[]): boolean =>
  settings.every(
    ([name, value]) => name === 'entryW' || tuning[name as keyof FlightTuning] === value,
  );

const listed = (settings: readonly Setting[]): string =>
  settings
    .map(([name, value]) => `${name}=${value}`)
    .sort()
    .join();

interface Fitting {
  tuning: FlightTuning;
  entryW: number;
}

/** The recorded settings as a tuning, or null when they are not exactly those that today's model has. */
function tuningOf(settings: readonly Setting[]): Fitting | null {
  const given = new Map(settings);
  const entryW = given.get('entryW');
  const names = Object.entries(FLIGHT_TUNING);
  if (typeof entryW !== 'number' || given.size !== names.length + 1) return null;
  if (names.some(([name, value]) => typeof given.get(name) !== typeof value)) return null;
  given.delete('entryW');
  return { tuning: Object.fromEntries(given) as unknown as FlightTuning, entryW };
}

/**
 * How well a run fits today's game. `course`: that course has changed, so the ghost may fly through rocks.
 * `rules`: the ship has changed, so its time says little. `settings`: the same ship with other sliders or on
 * another device, which is fair to race. `course` and `rules` stay out of the default set.
 */
export type Fit = 'same' | 'settings' | 'rules' | 'course';

/** What to tell the player beside such a run. */
export const FIT_WORDS: Readonly<Record<Fit, string>> = {
  same: '',
  settings: 'Flown with other settings.',
  rules: 'Old rules: the ship has changed since this run, so it can be watched but not raced.',
  course: 'Old course: this course has changed since this run, so the ghost no longer fits it.',
};

/** `leg` is the course of the run's number and density as today's game builds it. */
export function fitOf(
  { course, rules }: Readonly<GhostRun>,
  { leg, tuning, entryW }: Readonly<Pick<Flight, 'leg' | 'tuning' | 'entryW'>>,
): Fit {
  if (course.stamp !== courseStamp(leg)) return 'course';
  if (rules.version !== RULES_VERSION || rules.model !== modelStamp()) return 'rules';
  const isSame = !rules.changed && listed(rules.settings) === listed(settingsOf(tuning, entryW));
  return isSame ? 'same' : 'settings';
}

/** A run flown again by its recorded hands, with the settings it had, one step at a time. */
export class Replay {
  readonly flight: Flight;
  /** What was held in the last step. */
  readonly hands = newHands();
  input: FlightInput = toInput(this.hands);
  private readonly held: Held = { axes: [], buttons: [] };
  private step = 0;

  private constructor(
    private readonly run: Readonly<GhostRun>,
    leg: FlightLeg,
    { tuning, entryW }: Fitting,
  ) {
    this.flight = createFlight(leg, entryW, tuning);
  }

  /**
   * `leg` is the course of the run as today's game builds it. Null when the run cannot be flown again: it is of
   * another course or another model, or its settings changed on the way.
   */
  static of(run: Readonly<GhostRun>, leg: FlightLeg): Replay | null {
    const { course, rules } = run;
    const set = tuningOf(rules.settings);
    if (set === null || rules.changed || rules.model !== modelStamp()) return null;
    return course.stamp === courseStamp(leg) ? new Replay(run, leg, set) : null;
  }

  /** Steps flown so far. */
  get steps(): number {
    return this.step;
  }

  /** Flies one step. False, and nothing flown, when the run is over. */
  next(): boolean {
    const { run, flight, hands, held } = this;
    if (this.step >= run.steps || flight.outcome !== null) return false;
    this.input = toInput(named(run, handsOn(run, this.step, held), hands));
    stepFlight(flight, this.input, DT);
    this.step += 1;
    return true;
  }
}

/**
 * Flies the run again and compares every sample and event. True proves it: these hands make this flight. It says
 * nothing about whether the settings were fair, see `fitOf`. It takes as long as simulating the flight does.
 */
export function isProven(run: Readonly<GhostRun>, leg: FlightLeg): boolean {
  const replay = Replay.of(run, leg);
  if (replay === null) return false;
  const recorder = new FlightRecorder(replay.flight, { ...run.course, options: {} });
  while (replay.next()) recorder.step(replay.input);
  const again = recorder.finish(run.pilot);
  if (again === null || again.steps !== run.steps) return false;
  // The camera is not flown, so its flag is no part of the proof.
  const isSame = (value: number, i: number): boolean =>
    i % STRIDE === STRIDE - 1
      ? (value | FLAGS.freeCam) === (run.track[i]! | FLAGS.freeCam)
      : value === run.track[i];
  return again.track.every(isSame) && JSON.stringify(again.events) === JSON.stringify(run.events);
}

function toInput(hands: Readonly<FlightHands>): FlightInput {
  const {
    pitch,
    yaw,
    roll,
    dirX,
    dirY,
    dirZ,
    thrust,
    reverse,
    boost,
    dodge,
    brake,
    drive,
    drift,
    sling,
    back,
  } = hands;
  const engine = drive ? 'drive' : 'rocket';
  return {
    engine,
    pitch,
    yaw,
    roll,
    dirX,
    dirY,
    dirZ,
    thrust,
    reverse,
    boost,
    dodge,
    brake,
    drift,
    sling,
    back,
  };
}

const PROBE = {
  entryW: 0.8,
  steps: 960,
  /** The state is read this often, in steps. */
  every: 40,
  /** What is pressed, from which step to which. */
  thrust: [60, 420],
  boost: [150, 156],
  dodge: [240, 246],
  stall: [520, 526],
  /** From here on the gravity drive flies. */
  drive: 800,
};

/** A ring to take, a rock on the entry line to hit, and one that swings close by. */
const PROBE_LEG: FlightLeg = {
  seed: 0,
  length: 4000,
  rocks: [
    { x: 0, y: 0, z: 90, radius: 20, vx: 0, vy: 0, vz: 0 },
    {
      ...{ x: 0, y: 60, z: 260, radius: 30, vx: 3, vy: -8, vz: 0 },
      swing: { ax: 40, ay: 0, az: 0, bx: 0, by: 30, bz: 10, seconds: 7 },
    },
  ],
  wisps: [{ x: 0, y: 0, z: 40 }],
  orbs: [{ x: 0, y: 0, z: 50 }],
  gates: [{ x: 0, y: 0, z: 30, radius: 60 }],
  destination: { x: 0, y: 0, z: 4000, radius: 100, name: '' },
  par: 30,
  bounds: { x: [-300, 300], y: [-300, 300], z: [-100, 4100] },
};

/** A hull so close under the entry line that the field meets it at once: a glide until the nose comes up. */
const PROBE_HULL: FlightLeg = {
  ...PROBE_LEG,
  rocks: [],
  surfaces: [{ x: 0, y: -25, z: 0, normal: [0, 1, 0], along: [0, 0, 1], length: 9000, width: 900 }],
};

let model: number | undefined;

/**
 * A stamp of the flight model itself, taken by flying two short fixed flights and hashing where they go, together
 * with the model's own tuning. So nobody has to remember to raise a number when the model changes.
 */
export function modelStamp(): number {
  model ??= probe(FLIGHT_TUNING);
  return model;
}

/** `modelStamp` for a model with this tuning. */
export function probe(tuning: Readonly<FlightTuning>): number {
  const settings = hashString(listed(settingsOf(tuning, PROBE.entryW)));
  return hashString([settings, ...sample(PROBE_LEG, tuning), ...sample(PROBE_HULL, tuning)].join());
}

/** The probe's flight on one course: the state, read every few steps. */
function sample(leg: FlightLeg, tuning: Readonly<FlightTuning>): number[] {
  const flight = createFlight(leg, PROBE.entryW, { ...tuning });
  const during = (step: number, [from, to]: number[]): boolean => step >= from! && step < to!;
  const seen: number[] = [];
  for (let step = 0; step < PROBE.steps; step++) {
    const isDodge = during(step, PROBE.dodge);
    const isDrive = step >= PROBE.drive;
    const input: FlightInput = {
      ...idle(),
      engine: isDrive ? 'drive' : 'rocket',
      pitch: step < PROBE.boost[0]! ? 0.5 : 0,
      yaw: isDodge ? -1 : 0,
      roll: during(step, PROBE.thrust) ? 0.25 : 0,
      dirX: isDrive ? 0.6 : 0,
      thrust: during(step, PROBE.thrust),
      boost: during(step, PROBE.boost),
      dodge: isDodge || during(step, PROBE.stall),
    };
    stepFlight(flight, input, DT);
    if (step % PROBE.every !== 0) continue;
    const { x, y, z, vx, vy, vz, w, nose, up, fuel, hull, dodgeReady } = flight;
    seen.push(x, y, z, vx, vy, vz, w, ...nose, ...up, fuel, hull, dodgeReady);
  }
  return seen;
}
