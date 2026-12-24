import type { Hand } from '@/pieces';
import { ghosts, lessons, momentum } from '@/sim';
import type { Flight } from './adapter';
import {
  buildCourse,
  chooseCourse,
  HANDS,
  LESSON_FLIGHTS,
  LESSONS_AT,
  LESSONS_VERSION,
  lessonAt,
} from './courses';
import { type Child, el } from './dom';
import { defaultTuning } from './ghost-race';
import type { GhostWatch } from './ghost-watch';

const TUNING = {
  step: 1 / 120,
  storageKey: 'solar-sling.lessons',
  /** A miss is left on the screen so long before the next try begins by itself, s. */
  again: 1.2,
  /** And the end of a flight shown before the player's turn, s. */
  shown: 0.8,
  /** The pilot holds a stick or a trigger at least so far for its key to light up. */
  held: 0.15,
  /** And it stays lit for so long, s. */
  linger: 0.25,
  marks: 3,
};

type Choice = (typeof LESSON_FLIGHTS)[number];

/** The names of the keys or buttons for each hand of the words, as they are on what the player holds. */
export type HandNames = Readonly<
  Record<Hand | 'next' | 'again' | 'show' | 'skip', readonly string[]>
>;

/** What the pilot who shows a move holds, and what happened since the last frame. */
type Shown = Pick<GhostWatch, 'hands' | 'events'>;

export interface LessonActions {
  again(): void;
  next(): void;
  /** Shows the move once more. */
  show(): void;
  /** Ends the showing: it is the player's turn. */
  skip(): void;
  /** Goes to a lesson, by the number of its first flight. */
  open(number: number): void;
}

/** What the browser keeps between visits: how each flight went, by its lesson and its place there. */
type Kept = Record<string, lessons.Progress>;

export function readProgress(text: string | null): Kept {
  try {
    const { version, flights } = JSON.parse(text ?? '') as { version: number; flights: Kept };
    if (version !== LESSONS_VERSION) return {};
    const isWhole = ({ tries, running, marks, best }: lessons.Progress): boolean =>
      [tries, running, marks].every(Number.isFinite) && (best === null || Number.isFinite(best));
    return Object.fromEntries(Object.entries(flights).filter(([, p]) => isWhole(p)));
  } catch {
    return {};
  }
}

const keyOf = ({ lesson, flight }: Choice): string =>
  `${lesson.id}-${lesson.flights.indexOf(flight)}`;

const starsOf = (marks: number): HTMLElement =>
  el(
    'span',
    'stars',
    ...Array.from({ length: TUNING.marks }, (_, i) => el('i', i < marks ? 'on' : '')),
  );

/** The pilot's flight that shows a move. It is flown here and now, in some thousandths of a second. */
export function flyLesson(
  number: number,
  entryW: number,
  model: Partial<momentum.FlightTuning>,
  isFree = false,
): ghosts.GhostRun | null {
  const choice = lessonAt(number);
  if (!choice) return null;
  const { flight: task, lesson } = choice;
  const course = chooseCourse(number, 1);
  const leg = buildCourse(course);
  const flight = momentum.createFlight(leg, entryW, defaultTuning(leg, model));
  const seen = { freeCam: isFree, lookX: 0, lookY: 0 };
  const recorder = new ghosts.FlightRecorder(flight, course, seen);
  const pilot = lessons.lessonPilot(task);
  while (lessons.verdictOf(task, flight) === null) {
    const input = ghosts.roundInput(pilot(flight), flight.tuning);
    momentum.stepFlight(flight, input, TUNING.step);
    recorder.step(input, seen);
  }
  return recorder.finish({ name: lesson.name, rung: 'ace', when: 0 });
}

/**
 * The lessons on the page: the words over the picture, what became of each try, and what to press next. The page flies
 * the ship and asks here when a try is over.
 */
export class LessonDesk {
  readonly root = el('div', 'lesson');
  /** The flight of a lesson that is being flown, or null on any other course. */
  current: Choice | null = null;
  verdict: lessons.Verdict | null = null;
  private number = 0;
  private wait = 0;
  /** Flights whose move was shown since the page was opened. */
  private readonly shown = new Set<number>();
  private progress: Kept = {};
  private isShowing = false;
  /** What a miss had to say. It stands in place of the words until the next try is over. */
  private hint = '';
  private times: lessons.MarkTimes | null = null;
  private seconds = 0;
  private lit: Partial<Record<Hand, HTMLElement[]>> = {};
  /** Seconds for which each key stays lit. */
  private glow = new WeakMap<HTMLElement, number>();
  private last = '';

  constructor(
    private readonly actions: LessonActions,
    /** The page shows the way to the lessons. Without it they are all still here, and nothing leads to them. */
    readonly isOffered: boolean,
  ) {
    this.root.hidden = true;
    try {
      this.progress = readProgress(localStorage.getItem(TUNING.storageKey));
    } catch {
      // The browser refuses storage inside some frames. The marks then last for this visit.
    }
  }

  /** Call it with every new flight on any course. */
  start(number: number): void {
    if (number !== this.number) this.hint = '';
    this.number = number;
    this.current = lessonAt(number) ?? null;
    this.verdict = null;
    this.isShowing = false;
    this.wait = 0;
    this.last = '';
    this.root.hidden = true;
  }

  /** The move of this flight was not shown yet, and was never done either. */
  get wantsShow(): boolean {
    const { current, number, shown } = this;
    return current !== null && !shown.has(number) && !this.progress[keyOf(current)]?.marks;
  }

  get hasPushMark(): boolean {
    return this.current?.lesson.hasPushMark ?? false;
  }

  /** The try is over, whether or not the ship has arrived anywhere. */
  get isOver(): boolean {
    return this.verdict !== null;
  }

  /** Somebody who can fly it, for checks without a person. */
  pilot(): momentum.Pilot | null {
    return this.current && lessons.lessonPilot(this.current.flight);
  }

  /** The panel with the marks is up and waits for the player. */
  get isDone(): boolean {
    return this.verdict === 'passed' && this.current!.isLast;
  }

  /** The first lesson without a mark, or the first of all. */
  get first(): number {
    const at = LESSON_FLIGHTS.findIndex((choice) => !this.progress[keyOf(choice)]?.marks);
    return LESSONS_AT + Math.max(0, at);
  }

  show(): void {
    this.shown.add(this.number);
    this.hint = '';
    this.isShowing = true;
    this.wait = 0;
    this.last = '';
  }

  /** After every step of the player's flight. */
  see(s: Readonly<Flight>): void {
    const { current } = this;
    if (!current || this.verdict) return;
    this.verdict = lessons.verdictOf(current.flight, s);
    if (!this.verdict) return;
    const { flight, lesson } = current;
    const key = keyOf(current);
    const isPassed = this.verdict === 'passed';
    this.seconds = s.seconds;
    this.times = isPassed && !lesson.isByTries ? lessons.markTimes(flight, s.tuning) : null;
    const was = this.progress[key] ?? lessons.noProgress();
    this.progress[key] = lessons.count(was, this.verdict, s.seconds, this.times);
    this.hint = this.verdict === 'passed' ? '' : (flight.hints[this.verdict] ?? '');
    this.keep();
  }

  /** Time goes by after a try, or after the move was shown to its end. True when the next flight is to begin. */
  isDue(dt: number): boolean {
    if (this.isDone && !this.isShowing) return false;
    this.wait += dt;
    return this.wait >= (this.isShowing ? TUNING.shown : TUNING.again);
  }

  /** On every frame. `pilot` is the one who shows the move, `dt` seconds after the last frame, or null. */
  update(names: HandNames, pilot: Readonly<Shown> | null, dt = 0, isUp = true): void {
    const { current, root, isShowing, verdict, hint } = this;
    root.hidden = current === null || !isUp;
    if (!current || !isUp) return;
    const now = JSON.stringify([this.number, isShowing, verdict, hint, names]);
    if (now !== this.last) {
      this.last = now;
      this.lit = {};
      const states = {
        'is-shown': isShowing,
        'is-passed': verdict === 'passed' && !isShowing,
        'is-missed': this.isOver && verdict !== 'passed' && !isShowing,
        'is-done': this.isDone && !isShowing,
      };
      for (const [name, isOn] of Object.entries(states)) root.classList.toggle(name, isOn);
      root.replaceChildren(...this.lines(current, names));
    }
    if (pilot) this.light(pilot, dt);
  }

  /** The nine with their marks, to go to any of them. */
  list(): HTMLElement {
    const here = this.current?.lesson;
    const chips = LESSON_FLIGHTS.flatMap((choice, i) => {
      const { lesson, number, flight } = choice;
      if (lesson.flights[0] !== flight) return [];
      const last = LESSON_FLIGHTS.find((c) => c.lesson === lesson && c.isLast)!;
      const marks = this.progress[keyOf(last)]?.marks ?? 0;
      const chip = this.button(lesson === here ? 'chip here' : 'chip', () =>
        this.actions.open(LESSONS_AT + i),
      );
      chip.title = lesson.name;
      chip.append(String(number), starsOf(marks));
      return [chip];
    });
    return el('div', 'chips', ...chips);
  }

  private lines(current: Choice, names: HandNames): HTMLElement[] {
    const { lesson, number, flight } = current;
    const { actions } = this;
    if (this.isShowing) {
      const skip = this.button('go', actions.skip, 'Your turn ', ...caps(names.skip));
      return [el('p', 'say', ...this.words(flight.words, names)), skip];
    }
    if (this.isDone) {
      return [
        el('h2', '', `${number}  ${lesson.name}`),
        starsOf(this.progress[keyOf(current)]!.marks),
        el('p', 'small', this.wish(current)),
        el(
          'div',
          'buttons',
          this.button('go', actions.next, 'Next ', ...caps(names.next)),
          this.button('', actions.again, 'Again ', ...caps(names.again)),
          this.button('', actions.show, 'Watch ', ...caps(names.show)),
        ),
        this.list(),
      ];
    }
    if (this.verdict === 'passed') return [el('p', 'say', 'Yes! Now the next one.')];
    return [el('p', 'say', ...this.words(this.hint || flight.words, names))];
  }

  /** The time, and what the next mark asks for. */
  private wish(current: Choice): string {
    const { marks } = this.progress[keyOf(current)]!;
    if (current.lesson.isByTries)
      return marks === TUNING.marks
        ? 'Three times running. You have it.'
        : `Next mark: pass ${marks === 1 ? 'twice' : 'three times'} running`;
    const time = `${this.seconds.toFixed(2)} s`;
    if (!this.times || marks === TUNING.marks) return time;
    const { good, best } = this.times;
    // Rounded down, so that who flies the number that is shown has the mark.
    const next = Math.floor(100 * (marks === 1 ? good : best)) / 100;
    return `${time}. Next mark: ${next.toFixed(2)} s`;
  }

  /** Words with the keys in place of the names in braces. */
  private words(text: string, names: HandNames): Child[] {
    return text.split(/\s*\{(\w+)\}/).map((part, i) => {
      const hand = HANDS.find((h) => h === part);
      if (i % 2 === 0 || !hand) return part;
      const keys = caps(names[hand]);
      this.lit[hand] = keys;
      return el('span', 'hand', ...keys);
    });
  }

  /** Lights up the keys that the pilot holds. A tap is shorter than an eye needs, so each stays lit for a moment. */
  private light({ hands, events }: Readonly<Shown>, dt: number): void {
    const { held, linger } = TUNING;
    const { pitch, yaw, thrust, sling } = hands;
    // The press lasts a single step of the flight, which most frames miss.
    const kick = events.find(({ type }) => type === 'dodge' || type === 'stall');
    const dodge = kick !== undefined;
    const aside = kick?.type === 'dodge' ? (kick.x ?? 0) : 0;
    const ways = [pitch < -held, yaw < -held, pitch > held, yaw > held];
    const isOn: Record<Hand, readonly boolean[]> = {
      nose: ways,
      side: [aside < 0, aside > 0],
      right: [dodge],
      thrust: [thrust > held],
      sling: [sling],
      dodge: [dodge],
    };
    for (const hand of HANDS) {
      const keys = this.lit[hand] ?? [];
      keys.forEach((key, i) => {
        // A stick is one thing for every way.
        const isHeld = keys.length === 1 ? isOn[hand].some(Boolean) : isOn[hand][i];
        const left = isHeld ? linger : Math.max(0, (this.glow.get(key) ?? 0) - dt);
        this.glow.set(key, left);
        key.classList.toggle('on', left > 0);
      });
    }
  }

  private button(name: string, does: () => void, ...children: Child[]): HTMLButtonElement {
    const button = el('button', name, ...children);
    button.type = 'button';
    button.addEventListener('click', () => {
      // Space flies the ship, and must not press the button again.
      button.blur();
      does();
    });
    return button;
  }

  private keep(): void {
    try {
      const { progress: flights } = this;
      localStorage.setItem(
        TUNING.storageKey,
        JSON.stringify({ version: LESSONS_VERSION, flights }),
      );
    } catch {
      // They are still there for this visit.
    }
  }
}

const caps = (names: readonly string[]): HTMLElement[] =>
  names.map((name) => el('span', 'cap', name));
