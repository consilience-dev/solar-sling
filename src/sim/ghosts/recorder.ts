import type { GhostEvent, GhostRun, GhostShip, HandNames, Held, Vec } from './types';
import { cleanName, copySettings, FLAGS, isName, LIMITS, UNITS, whole } from './units';

const { stepsPerSample, position, speed, direction } = UNITS;

/** Writes a flight down while it is flown. Make one at the start, and call `step` after every step of the model. */
export class Recorder {
  private steps = 0;
  private readonly track: number[] = [];
  private readonly handsFrom: number[] = [];
  private readonly hands: number[] = [];
  private readonly events: GhostEvent[] = [];
  private readonly held: number[];

  constructor(
    ship: Readonly<GhostShip>,
    private readonly names: Readonly<HandNames>,
  ) {
    this.held = new Array<number>(names.axes.length + 1).fill(0);
    this.sample(ship);
  }

  /** The ship after a step, and the hands that flew it. A flight that runs too long is no longer written down. */
  step(ship: Readonly<GhostShip>, hands: Readonly<Held>): void {
    if (this.steps < LIMITS.steps) {
      this.hold(hands);
      if ((this.steps + 1) % stepsPerSample === 0) this.sample(ship);
    }
    this.steps += 1;
  }

  /** Something that happened on the last step. `way` is a unit vector. */
  event(name: string, index = 0, way: Readonly<Vec> = [0, 0, 0]): void {
    if (!isName(name)) throw new Error(`Not a name for an event: ${name}`);
    if (this.events.length >= LIMITS.events) return;
    const [x, y, z] = way;
    this.events.push({
      step: this.steps,
      name,
      index: Math.min(LIMITS.index, Math.max(0, whole(index, 1))),
      way: [whole(x, UNITS.way), whole(y, UNITS.way), whole(z, UNITS.way)],
    });
  }

  /** The run up to now, or null when nothing was flown or it was too long. */
  finish(
    ship: Readonly<GhostShip>,
    { pilot, course, rules }: Readonly<Pick<GhostRun, 'pilot' | 'course' | 'rules'>>,
  ): GhostRun | null {
    const { steps, track, events } = this;
    if (steps === 0 || steps > LIMITS.steps) return null;
    // The end has a sample of its own. The recording may go on after this, so it is not kept.
    const kept = track.length;
    if (steps % stepsPerSample !== 0) this.sample(ship);
    const all = Int32Array.from(track);
    track.length = kept;
    return {
      pilot: {
        name: cleanName(pilot.name),
        rung: pilot.rung,
        when: Math.max(0, whole(pilot.when, 1)),
      },
      course: { ...course, options: copySettings(course.options) },
      rules: { ...rules, settings: copySettings(rules.settings) },
      steps,
      track: all,
      handNames: { axes: [...this.names.axes], buttons: [...this.names.buttons] },
      handsFrom: Int32Array.from(this.handsFrom),
      hands: Int32Array.from(this.hands),
      events: events.slice(),
    };
  }

  private sample({ x, y, z, vx, vy, vz, nose, up, ...is }: Readonly<GhostShip>): void {
    for (const value of [x, y, z]) this.track.push(whole(value, position));
    for (const value of [vx, vy, vz]) this.track.push(whole(value, speed));
    for (const value of [...nose, ...up]) this.track.push(whole(value, direction));
    this.track.push(
      (is.thrusting ? FLAGS.thrusting : 0) |
        (is.stalled ? FLAGS.stalled : 0) |
        (is.freeCam ? FLAGS.freeCam : 0),
    );
  }

  private hold({ axes, buttons }: Readonly<Held>): void {
    const { held } = this;
    const last = held.length - 1;
    let isNew = this.steps === 0;
    const set = (i: number, value: number): void => {
      if (held[i] === value) return;
      held[i] = value;
      isNew = true;
    };
    for (let i = 0; i < last; i++) {
      set(i, whole(Math.min(1, Math.max(-1, axes[i] ?? 0)), UNITS.stick));
    }
    set(
      last,
      buttons.reduce((down, isDown, i) => down | (isDown ? 1 << i : 0), 0),
    );
    if (!isNew) return;
    this.handsFrom.push(this.steps);
    this.hands.push(...held);
  }
}
