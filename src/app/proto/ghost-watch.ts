import { moveWord } from '@/render/momentum/ghosts';
import { ghosts, type momentum } from '@/sim';
import { RingLock } from './lock';

const TUNING = {
  step: 1 / 120,
  /** The longest frame that is played in full, s. A longer one is a hitch, and is played short. */
  longestFrame: 0.1,
  /** The speeds, in the order that the button goes through them. */
  rates: [1, 0.5, 0.25],
  /** How far the button goes back, s. */
  back: 5,
};

type Flight = momentum.Flight;

/** Whose camera: the one that the pilot of the run had, or the watcher's own. */
export type Seat = 'theirs' | 'mine';

/** A move on the strip along the bottom. */
export interface StripMark {
  /** Where on the strip, 0 to 1. */
  at: number;
  word: string;
}

/** What the camera does from the seat of the run's pilot. */
export interface SeatView {
  isFree: boolean;
  lookX: number;
  lookY: number;
}

/**
 * Watching a run without racing it. The run is flown again by its recorded hands, so the page can draw it, light
 * up the gauges and sound it exactly as it does for a flight of the player's own: `prev`, `flight`, `alpha` and
 * `events` take the place of the page's.
 */
export class GhostWatch {
  seat: Seat = 'theirs';
  isPaused = false;
  /** The part of a step to draw between `prev` and `flight`. */
  alpha = 0;
  /** What happened in the last frame. */
  events: momentum.FlightEvent[] = [];
  /** The last frame went to another moment, so trails and sparks must begin anew. */
  hasJumped = false;
  readonly marks: readonly StripMark[];
  readonly lock: RingLock;
  private readonly held = ghosts.newHands();
  private readonly pose = ghosts.newPose();
  private rateAt = 0;
  private carry = 0;
  private jump: number | null = null;

  private constructor(
    readonly run: ghosts.GhostRun,
    private readonly leg: momentum.FlightLeg,
    private now: ghosts.Replay,
    /** The same flight, one step behind. */
    private before: ghosts.Replay,
  ) {
    this.lock = new RingLock(leg);
    this.lock.isFree = this.poseNow().freeCam;
    this.marks = marksOf(run);
  }

  /** Null when the run cannot be flown again, see `ghosts.Replay.of`. */
  static of(run: ghosts.GhostRun, leg: momentum.FlightLeg): GhostWatch | null {
    const now = ghosts.Replay.of(run, leg);
    const before = ghosts.Replay.of(run, leg);
    return now && before && new GhostWatch(run, leg, now, before);
  }

  get flight(): Flight {
    return this.now.flight;
  }

  get prev(): Flight {
    // A ship that was set back to its last ring did not fly there.
    if (this.flight.events.some(({ type }) => type === 'back')) return this.flight;
    return this.before.flight;
  }

  get rate(): number {
    return TUNING.rates[this.rateAt]!;
  }

  /** The moment that is drawn, s. */
  get seconds(): number {
    const { steps } = this.now;
    return steps > 0 ? (steps - 1 + this.alpha) * TUNING.step : 0;
  }

  /** The length of the run, s. */
  get length(): number {
    return ghosts.secondsOf(this.run);
  }

  get isOver(): boolean {
    return this.now.steps >= this.run.steps;
  }

  /** What the pilot held at this moment, to light up the controls with. */
  get hands(): Readonly<ghosts.FlightHands> {
    return ghosts.flightHandsAt(this.run, this.seconds, this.held);
  }

  /** The camera that the pilot had. From the watcher's own seat it is null, and the page's camera counts. */
  get view(): SeatView | null {
    if (this.seat === 'mine') return null;
    const { lookX, lookY } = this.hands;
    return { isFree: this.lock.isFree, lookX, lookY };
  }

  /** Plays on by `dt` real seconds. */
  frame(dt: number): void {
    this.events = [];
    this.hasJumped = this.jump !== null;
    if (this.jump !== null) {
      this.fly(this.jump);
      this.jump = null;
      return;
    }
    if (this.isPaused || this.isOver) return;
    this.carry += Math.min(dt, TUNING.longestFrame) * this.rate;
    while (this.carry >= TUNING.step && this.next()) {
      this.events.push(...this.flight.events);
      this.carry -= TUNING.step;
    }
    this.hasJumped = this.events.some(({ type }) => type === 'back');
    this.alpha = this.isOver ? 1 : this.carry / TUNING.step;
  }

  /** The next slower speed, and after the slowest the full one. */
  changeRate(): void {
    this.rateAt = (this.rateAt + 1) % TUNING.rates.length;
  }

  changeSeat(): void {
    this.seat = this.seat === 'theirs' ? 'mine' : 'theirs';
  }

  back(): void {
    this.goTo(this.target - TUNING.back);
  }

  again(): void {
    this.goTo(0);
    this.isPaused = false;
  }

  /** Goes to a moment with the next frame, also while paused. Backwards it flies the run from its start. */
  goTo(seconds: number): void {
    const step = Math.round(seconds / TUNING.step);
    this.jump = Math.min(this.run.steps, Math.max(0, step));
  }

  /** Where it is, or is about to go, s: so that two quick presses go back twice as far. */
  private get target(): number {
    return this.jump === null ? this.seconds : this.jump * TUNING.step;
  }

  private fly(step: number): void {
    if (step < this.now.steps) {
      this.now = ghosts.Replay.of(this.run, this.leg)!;
      this.before = ghosts.Replay.of(this.run, this.leg)!;
      this.lock.reset(this.leg);
      this.lock.isFree = this.poseNow().freeCam;
    }
    while (this.now.steps < step && this.next());
    this.carry = 0;
    this.alpha = this.isOver ? 1 : 0;
  }

  private next(): boolean {
    const { now, before, lock } = this;
    if (now.steps > 0 && !this.isOver) before.next();
    if (!now.next()) return false;
    lock.follow(now.flight);
    // The pilot pressed the button for the camera here.
    if (this.poseNow().freeCam !== lock.isFree) lock.press(now.flight);
    return true;
  }

  private poseNow(): ghosts.GhostPose {
    return ghosts.poseAt(this.run, this.now.steps * TUNING.step, this.pose);
  }
}

function marksOf(run: ghosts.GhostRun): StripMark[] {
  const pose = ghosts.newPose();
  const marks: StripMark[] = [];
  for (const event of run.events) {
    const word = moveWord(event, ghosts.poseAt(run, event.step * TUNING.step, pose));
    if (word) marks.push({ at: event.step / run.steps, word });
  }
  return marks;
}
