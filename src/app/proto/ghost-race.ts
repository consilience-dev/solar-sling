import { fetchedMap } from '@/pieces';
import { GHOST_COLORS, type GhostShip } from '@/render/momentum/ghosts';
import { ghosts, map, momentum } from '@/sim';
import { fitTuning, isFreeFlight } from './adapter';
import { chooseCourse, courseOf, LIGHTHOUSE, PAIR } from './courses';
import { arrivalSeconds } from './crossing';
import { deviceHome, type RunHome, runKey } from './run-home';
import { broughtUp } from './same-flights';
import { applySettings, DEFAULTS } from './tune';

const TUNING = {
  /** Steps that the simulated pilots fly in each frame while nobody flies: 1 to 5 ms of work, seldom more. */
  stepsAFrame: 60,
  /** While the player flies they get so many at a time, until this much of the frame is used, ms. */
  inFlight: { steps: 4, most: 1 },
  /** Seconds that a ghost stays at the gate after it has arrived. */
  linger: 1.5,
  /** Pasted runs kept for one course. The oldest makes room. */
  pasted: 8,
  /** Course numbers that are searched for the course of a pasted run. */
  numbers: 60,
};

/** A run of the player's and one of somebody else's, apart from the simulated ones and from each other. */
const COLORS = { best: GHOST_COLORS.player, last: '#c99a86', pasted: '#ff9ee8' };

const STEP = 1 / 120;

type Rival = ghosts.Rival;
type Flight = momentum.Flight;

/** A line of the list of ghosts on the start card and the results card. `name` may come from a stranger. */
export interface RivalLine {
  id: string;
  name: string;
  color: string;
  seconds: number;
  missed: number;
  isOn: boolean;
  /** Without it the ghost cannot be switched on, and `note` says why. */
  canRace: boolean;
  note: string;
  /** What there is to see in it, where that is not the quick way. */
  shows?: string;
}

export interface Gap {
  name: string;
  color: string;
  /** Seconds behind the ghost, below 0 when ahead, and the same as text. */
  seconds: number;
  text: string;
}

/** A mark that the player has just passed in a system, and how far behind each ghost they were there. */
export interface SplitNews extends ghosts.Split {
  gaps: Gap[];
}

export interface RaceResult {
  /** The flight is the best on this course now. */
  isBest: boolean;
  /** The best before this flight. */
  before: ghosts.RunResult | null;
  /** One sentence for each ghost that flew along. */
  lines: string[];
  /** In a system: every mark of this flight in order, and the gate. None on a course of rings. */
  splits: SplitNews[];
}

export type Pasted =
  | { ok: false; words: string }
  /** `isHere`: it belongs to the course that is being flown. If not, `words` says to which. */
  | { ok: true; words: string; id: string; isHere: boolean };

/** What is known of one course, for as long as the page is open. */
interface Course {
  leg: momentum.FlightLeg;
  maker: ghosts.GhostMaker;
  best: Rival | null;
  /** Where the best for the settings of the last flight is kept. */
  key: string;
  last: Rival | null;
  pasted: Rival[];
  /** What the player ticked. Until then the default. */
  chosen: Set<string> | null;
}

interface Slot {
  id: string;
  rival: Rival;
  ship: GhostShip;
  pose: ghosts.GhostPose;
}

/** The setting that the simulated pilots fly with: the page as it is before anybody moves a slider. */
export function defaultTuning(
  leg: Readonly<momentum.FlightLeg>,
  model: Partial<momentum.FlightTuning>,
): momentum.FlightTuning {
  const tuning = { ...momentum.FLIGHT_TUNING, ...model };
  applySettings(DEFAULTS, tuning);
  fitTuning(tuning, leg);
  return tuning;
}

/** In a system the ghosts fly the lines that its map has for them, and on a course of rings their own way. */
function crewFor({ kind }: ghosts.CourseChoice): ghosts.Crew | undefined {
  const lines = fetchedMap(kind)?.lines?.();
  if (!lines) return undefined;
  return LINE_CREW.map(({ rung, name }) => ({
    rung,
    name,
    tries: [() => momentum.linePilot(lines[rung])],
  }));
}
/** For a course that has to be fetched, and does not arrive. */
export const NOT_HERE = 'This course did not arrive. Try again.';

/** The Pilot first, because that is the one that is on. */
const LINE_CREW = [
  { rung: 'pilot', name: 'Pilot' },
  { rung: 'cadet', name: 'Cadet' },
  { rung: 'ace', name: 'Ace' },
  { rung: 'legend', name: 'Legend' },
] as const;

/** Ghosts on the page: which there are, which fly, where they are now, and how the player does against them. */
export class GhostRace {
  private readonly courses = new Map<string, Course>();
  private here: Course | null = null;
  private tuning: momentum.FlightTuning = momentum.FLIGHT_TUNING;
  private readonly slots: (Slot | null)[] = Array.from({ length: ghosts.MOST_GHOSTS }, () => null);
  private readonly list: (GhostShip | null)[] = this.slots.map(() => null);
  private seconds = 0;
  /** Rings that the player has taken in this flight. */
  private readonly taken = new Set<number>();
  /** The player's charge when it was last asked for. */
  private charge = 0;
  private asks = 1;
  private marks = 0;
  private pastes = 0;

  constructor(
    private readonly entryW: number,
    /** What the page changes in the model's own tuning. */
    private readonly model: Partial<momentum.FlightTuning> = {},
    private readonly home: RunHome = deviceHome(),
  ) {}

  /** Call it with every new flight, also on the same course. */
  start(choice: ghosts.CourseChoice, { leg, tuning }: Pick<Flight, 'leg' | 'tuning'>): void {
    this.seconds = this.charge = this.marks = 0;
    this.asks = map.asksOf(leg);
    this.slots.fill(null);
    this.taken.clear();
    this.tuning = tuning;
    this.here = isFreeFlight(leg) ? null : this.courseFor(choice, leg);
    if (this.here) this.recall(this.here, runKey(choice, tuning));
  }

  /** A flight that nobody else flies along with. */
  leave(): void {
    this.slots.fill(null);
    this.taken.clear();
    this.here = null;
  }

  /** Once in every frame. While the player flies it does only a little, because the frame has better uses. */
  work(isFlying = false, clock: () => number = () => performance.now()): void {
    const maker = this.here?.maker;
    if (!maker || maker.isDone) return;
    if (!isFlying) {
      maker.work(TUNING.stepsAFrame);
      return;
    }
    const { steps, most } = TUNING.inFlight;
    const from = clock();
    for (let left = TUNING.stepsAFrame; left > 0 && !maker.isDone; left -= steps) {
      maker.work(steps);
      if (clock() - from >= most) return;
    }
  }

  /**
   * The other ships at a moment of the flight, for the picture. Give the flight's clock with the part of a tick
   * that is drawn, or a ghost trembles beside the ship. A ghost keeps its place in the list; null is an empty one.
   */
  ships(seconds: number): readonly (GhostShip | null)[] {
    const { slots, list } = this;
    // A clock that went back is a new flight, whose first events are still to come.
    const from = seconds < this.seconds ? 0 : this.seconds;
    this.seconds = seconds;
    this.seat();
    slots.forEach((slot, i) => {
      list[i] = null;
      if (!slot || seconds > ghosts.secondsOf(slot.rival.run) + TUNING.linger) return;
      const { run } = slot.rival;
      ghosts.poseAt(run, seconds, slot.pose);
      slot.ship.events = ghosts.eventsBetween(run, from, seconds);
      slot.ship.isAhead = progressBy(run, seconds) > this.taken.size + this.marks;
      list[i] = slot.ship;
    });
    return list;
  }

  /**
   * How far behind each ghost the player is at a ring just taken. A ghost that never took it is left out. Call it at
   * every ring, because it also tells which ghosts are ahead.
   */
  gaps(ring: number, seconds: number): Gap[] {
    this.taken.add(ring);
    return this.gapsBy((run) => ghosts.gapAt(run, ring, seconds));
  }

  /**
   * In a system: the marks that the charge has passed since the last call, seldom more than one. Call it at every step
   * or every frame of the flight, with the ship as it is. On a course of rings nothing ever comes.
   */
  splits({ charge, seconds }: Readonly<Pick<Flight, 'charge' | 'seconds'>>): SplitNews[] {
    const passed = ghosts.marksBetween(this.charge, charge, this.asks);
    this.charge = charge;
    this.marks += passed.length;
    return passed.map((mark) => ({
      name: ghosts.markName(mark),
      seconds,
      gaps: this.gapsBy((run) => behind(seconds, ghosts.markAt(run, mark))),
    }));
  }

  private gapsBy(
    gapTo: (run: ghosts.GhostRun) => number | null,
    rivals: readonly Rival[] = this.racing(),
  ): Gap[] {
    const out: Gap[] = [];
    for (const rival of rivals) {
      const gap = gapTo(rival.run);
      if (gap === null) continue;
      const { name, color } = look(rival);
      out.push({ name, color, seconds: gap, text: ghosts.gapText(gap) });
    }
    return out;
  }

  /**
   * The flight has ended. `counts` is false for one that may not be a best, such as with the stabiliser on.
   * Practice never counts, and is not kept.
   */
  finish(run: ghosts.GhostRun | null, counts = true): RaceResult {
    const { here } = this;
    if (!run || !here) return { isBest: false, before: null, lines: [], splits: [] };
    const before = this.best;
    const last = this.rival('last', 'last', run, here.leg);
    const lines = this.racing().map((rival) =>
      ghosts.versusText(last.result, rival.result, inWords(rival)),
    );
    const splits = ghosts.isSystem(here.leg) ? this.splitsOf(run) : [];
    if (run.rules.changed) return { isBest: false, before, lines, splits };
    here.last = last;
    const isBest =
      counts && ghosts.canRace(last) && (before === null || ghosts.isBetter(last.result, before));
    if (isBest) {
      here.best = { ...last, id: 'best', from: 'best' };
      const code = ghosts.writeRunCode(run);
      if (code !== null) this.home.write(here.key, code);
    }
    return { isBest, before, lines, splits };
  }

  /** Each split of a flight of the player's, against every ghost of the list that came by the same mark, on or off. */
  private splitsOf(run: ghosts.GhostRun): SplitNews[] {
    return ghosts.splitsOf(run).map(({ name, seconds }) => ({
      name,
      seconds,
      gaps: this.gapsBy((ghost) => {
        const theirs = ghosts.splitsOf(ghost).find((split) => split.name === name);
        return behind(seconds, theirs?.seconds ?? null);
      }, this.all()),
    }));
  }

  /** Brings back the best that was kept for these settings, if it is by today's course and rules. */
  private recall(course: Course, key: string): void {
    if (course.key === key) return;
    course.key = key;
    const code = this.home.read(key);
    const read = code === null ? null : ghosts.readRunCode(code);
    if (!read?.ok) return;
    const kept = this.rival('best', 'best', broughtUp(read.run), course.leg);
    if (kept.fit === 'same' && ghosts.canRace(kept)) course.best = kept;
  }

  /** Every ghost of this course: the simulated ones from the slowest, the player's own, and pasted ones. */
  rivals(): RivalLine[] {
    const on = new Set(this.racing().map(({ id }) => id));
    const isSystem = this.here !== null && ghosts.isSystem(this.here.leg);
    return this.all().map((rival) => {
      const { id, from, fit, result, run } = rival;
      const canRace = ghosts.canRace(rival);
      let note = '';
      // The player's own runs differ from the present settings whenever a slider moved, which they know.
      if (fit !== 'same' && (from === 'pasted' || !canRace)) note = ghosts.FIT_WORDS[fit];
      if (!result.arrived) note = 'Did not arrive.';
      else if (run.rules.changed) note = 'Practice: its settings changed on the way.';
      const { seconds, missed } = result;
      const line = { id, ...look(rival), seconds, missed, isOn: on.has(id), canRace, note };
      // In a system the Cadet follows the buoys.
      return isSystem && id === 'cadet' ? { ...line, shows: 'the safe road' } : line;
    });
  }

  /** Switches a ghost on or off. False when it cannot be, or when as many are on as may be. */
  toggle(id: string): boolean {
    const { here } = this;
    const rival = this.all().find((r) => r.id === id);
    if (!here || !rival || !ghosts.canRace(rival)) return false;
    const chosen = new Set(this.racing().map((r) => r.id));
    if (!chosen.delete(id)) {
      if (chosen.size >= ghosts.MOST_GHOSTS) return false;
      chosen.add(id);
    }
    here.chosen = chosen;
    return true;
  }

  /** Switches a ghost on, and the last of the others off when as many fly as may. */
  against(id: string): void {
    const on = this.racing().map((rival) => rival.id);
    if (on.includes(id)) return;
    if (on.length >= ghosts.MOST_GHOSTS) this.toggle(on.at(-1)!);
    this.toggle(id);
  }

  /** The run behind a line of the list, for its run code or to watch it. */
  runOf(id: string): ghosts.GhostRun | null {
    return this.all().find((rival) => rival.id === id)?.run ?? null;
  }

  /**
   * Takes a run code from anybody. A run by today's rules is flown again, which takes about a tenth of a second,
   * and refused when it does not go as it says. A good one is switched on, on its own course.
   */
  async paste(text: string): Promise<Pasted> {
    const read = ghosts.readRunCode(text);
    if (!read.ok) return { ok: false, words: ghosts.CODE_WORDS[read.problem] };
    const run = broughtUp(read.run);
    const leg = await courseOf(run).catch(() => undefined);
    if (leg === undefined) return { ok: false, words: NOT_HERE };
    if (!leg || isFreeFlight(leg)) return { ok: false, words: ghosts.FIT_WORDS.course };
    const id = `pasted-${this.pastes++}`;
    const rival = this.rival(id, 'pasted', run, leg);
    if (rival.fit === 'course' || rival.fit === 'rules')
      return { ok: false, words: ghosts.FIT_WORDS[rival.fit] };
    if (run.rules.changed)
      return { ok: false, words: 'This was a practice flight: its settings changed on the way.' };
    if (!rival.result.arrived) return { ok: false, words: 'This flight did not arrive.' };
    if (!ghosts.isProven(run, leg))
      return { ok: false, words: 'This run code does not fly the way it says, so it was refused.' };

    const { kind, id: courseId, version, options } = run.course;
    const choice = { kind, id: courseId, version, options: Object.fromEntries(options) };
    const course = this.courseFor(choice as ghosts.CourseChoice, leg);
    const code = ghosts.writeRunCode(run);
    const known = course.pasted.find((other) => ghosts.writeRunCode(other.run) === code);
    if (!known) {
      course.pasted.push(rival);
      if (course.pasted.length > TUNING.pasted) course.pasted.shift();
    }
    const kept = known ?? rival;
    this.switchOn(course, kept.id);
    const isHere = course === this.here;
    const { name } = look(kept);
    const where = isHere ? '' : ` It is on ${courseName(run)}.`;
    return { ok: true, words: `${name} is in the list.${where}`, id: kept.id, isHere };
  }

  /** The best on this course since the page was opened, with the settings as they are. Others would not compare. */
  get best(): ghosts.RunResult | null {
    const { here, tuning, entryW } = this;
    if (!here?.best) return null;
    const { run, result } = here.best;
    return ghosts.fitOf(run, { leg: here.leg, tuning, entryW }) === 'same' ? result : null;
  }

  private courseFor(choice: ghosts.CourseChoice, leg: momentum.FlightLeg): Course {
    const stamp = String(ghosts.courseStamp(leg));
    let course = this.courses.get(stamp);
    if (!course) {
      const tuning = defaultTuning(leg, this.model);
      const maker = new ghosts.GhostMaker(leg, choice, tuning, this.entryW, crewFor(choice));
      course = { leg, maker, best: null, key: '', last: null, pasted: [], chosen: null };
      this.courses.set(stamp, course);
    }
    return course;
  }

  private rival(
    id: string,
    from: Rival['from'],
    run: ghosts.GhostRun,
    leg: momentum.FlightLeg,
  ): Rival {
    const { entryW } = this;
    const tuning = from === 'pasted' ? defaultTuning(leg, this.model) : this.tuning;
    const fit = ghosts.fitOf(run, { leg, tuning, entryW });
    return { id, from, run, result: resultOf(run, leg), fit };
  }

  private all(course = this.here): Rival[] {
    if (!course) return [];
    const simulated = course.maker.runs
      .map((run): Rival => {
        const result = resultOf(run, course.leg);
        return { id: run.pilot.rung, from: 'simulated', run, result, fit: 'same' };
      })
      .sort((a, b) => b.result.seconds - a.result.seconds);
    const own = [course.best, course.last].filter((rival) => rival !== null);
    return [...simulated, ...own, ...course.pasted];
  }

  /** The ghosts that are on. */
  private racing(course = this.here): Rival[] {
    const all = this.all(course);
    const on = course?.chosen ?? new Set(ghosts.defaultRivals(all));
    return all.filter((rival) => on.has(rival.id) && ghosts.canRace(rival));
  }

  private switchOn(course: Course, id: string): void {
    const chosen = new Set(this.racing(course).map((rival) => rival.id));
    chosen.add(id);
    // The one that was added first makes room.
    for (const other of chosen) {
      if (chosen.size <= ghosts.MOST_GHOSTS) break;
      if (other !== id) chosen.delete(other);
    }
    course.chosen = chosen;
  }

  /** Gives every ghost that is on a place, and lets the others go. Those that stay keep theirs. */
  private seat(): void {
    const { slots } = this;
    const racing = this.racing();
    slots.forEach((slot, i) => {
      if (slot && !racing.some(({ id, run }) => id === slot.id && run === slot.rival.run))
        slots[i] = null;
    });
    for (const rival of racing) {
      if (slots.some((slot) => slot?.id === rival.id)) continue;
      const free = slots.indexOf(null);
      if (free < 0) return;
      const pose = ghosts.newPose();
      const { name: label, color } = look(rival);
      slots[free] = { id: rival.id, rival, pose, ship: { pose, events: [], color, label } };
    }
  }
}

/** How a run compares. In a system its time goes on to the next star, as in the race. */
function resultOf(run: ghosts.GhostRun, leg: momentum.FlightLeg): ghosts.RunResult {
  const result = ghosts.resultOf(run, leg);
  if (result.charge === undefined) return result;
  return {
    ...result,
    seconds: arrivalSeconds(result.seconds, result.charge / 100, map.asksOf(leg)),
  };
}

const behind = (seconds: number, theirs: number | null): number | null =>
  theirs === null ? null : seconds - theirs;

/** How many rings a run has taken by a moment, and how many marks its charge has passed. */
function progressBy(run: Readonly<ghosts.GhostRun>, seconds: number): number {
  let rings = 0;
  for (const { name, step } of run.events)
    if ((name === 'ring' || name === 'charge') && step * STEP <= seconds) rings += 1;
  return rings;
}

function look({ from, run }: Readonly<Rival>): { name: string; color: string } {
  if (from === 'best') return { name: 'Your best', color: COLORS.best };
  if (from === 'last') return { name: 'Your last', color: COLORS.last };
  if (from === 'pasted') return { name: run.pilot.name || 'A guest', color: COLORS.pasted };
  return { name: run.pilot.name, color: GHOST_COLORS[run.pilot.rung] };
}

/** As it stands in a sentence. */
function inWords(rival: Readonly<Rival>): string {
  const { name } = look(rival);
  if (rival.from === 'simulated') return `the ${name}`;
  return rival.from === 'pasted' ? name : name.toLowerCase();
}

/** The number that the page has for the course of a run, and its rocks if they are not the usual ones. */
export function courseName({ course }: Readonly<ghosts.GhostRun>): string {
  if (course.kind === LIGHTHOUSE.kind) return 'the Lighthouse';
  if (course.kind === PAIR.kind) return 'the Pair';
  const options = new Map(course.options);
  const density = Number(options.get('density'));
  const rocks = density === DEFAULTS.rocks ? '' : `, with the rocks slider at ${density}`;
  for (let number = 1; number <= TUNING.numbers; number++) {
    const { kind, id } = chooseCourse(number, density);
    if (kind === course.kind && id === course.id) return `course ${number}${rocks}`;
  }
  return 'another course';
}
