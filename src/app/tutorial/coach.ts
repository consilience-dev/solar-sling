import type { HintId } from '@/content';
import type { CruiseState, GameMode, TransitInput, TransitSimApi, TransitState } from '@/contracts';
import { C_SU, DT, ShipMode } from '@/contracts';
import type { Assists, Prompt, SchoolLesson, TutorialStore } from '@/ui/tutorial/model';
import { FlightLesson } from './flight-lesson';
import {
  HintQueue,
  offerEventHints,
  offerFlightHints,
  offerHeatHint,
  offerStageHints,
} from './hints';
import { promptBuilder } from './lesson';
import { distanceTo, type Swing } from './pilot';
import type { SeenStore } from './seen';
import { lessonBodies, SwingLesson } from './swing-lesson';

const TUNING = {
  /** Seconds a sentence about the shop or the map stays up. */
  menuSeconds: 9,
  /** Seconds the last word of the lessons stays up. */
  goodbyeSeconds: 4,
  /** How much further the path preview reaches with the option on. */
  longPreview: 2.5,
  /** Pace of time near the first planet with the option on, and the longest it lasts, in seconds. */
  slowPace: 0.5,
  slowSeconds: 5,
  /** It starts this many seconds before the ring. */
  slowLead: 0.6,
};

const menuCard = promptBuilder(['upgrade', 'map'] as const);
const goodbyeCard = promptBuilder(['arrived'] as const);

/**
 * Teaches the game while it is played. The app calls it at the points named in each method. It only reads the
 * simulation, completes the player's input, and may take a lesson's ship back to an earlier state.
 */
export class Coach {
  private swing: SwingLesson | null = null;
  private flight: FlightLesson | null = null;
  private readonly hints: HintQueue;
  private isActive = false;
  private mode: GameMode = 'boot';
  private cardLeft = 0;
  private saysGoodbye = false;
  private isHeld = false;
  private wasDown = false;
  private slowUsed = 0;
  private transit: TransitState | null = null;

  constructor(
    private readonly sim: TransitSimApi,
    private readonly view: TutorialStore,
    private readonly seen: SeenStore,
  ) {
    const { hints, assists } = seen.get();
    view.seenHints.value = hints;
    view.assists.value = assists;
    this.hints = new HintQueue(
      (id) => seen.get().hints.has(id),
      (id) => this.markHint(id),
    );
  }

  /** A run starts. `isPlayed` is false for autoplay and scripted runs, which nobody needs to teach. */
  startRun(isPlayed: boolean): void {
    this.endRun();
    this.isActive = isPlayed;
  }

  endRun(): void {
    this.isActive = false;
    this.swing = null;
    this.flight = null;
    this.transit = null;
    this.saysGoodbye = false;
    this.hints.close();
    this.view.prompt.value = null;
    this.view.hint.value = null;
  }

  /** The player asked for a lesson again. Call before `startRun`. */
  forget(lesson: SchoolLesson): void {
    const lessons = new Set(this.seen.get().lessons);
    lessons.delete(lesson);
    this.seen.update({ lessons });
  }

  skip(): void {
    this.seen.update({ lessons: new Set<SchoolLesson>(['swing', 'flight']) });
    this.swing = null;
    this.flight = null;
    this.cardLeft = 0;
    this.view.prompt.value = null;
  }

  setAssists(change: Partial<Assists>): void {
    const assists = { ...this.seen.get().assists, ...change };
    this.seen.update({ assists });
    this.view.assists.value = assists;
  }

  /** The first system is entered through the centre lane while the lesson is on, so nobody has to choose. */
  get picksLane(): boolean {
    return this.isActive && this.needs('swing');
  }

  /** What to draw behind the action, or null. */
  get ghost(): Swing | null {
    return this.swing?.ghost ?? null;
  }

  /** Every change of mode, before the new mode prepares its data. */
  enterMode(mode: GameMode): void {
    this.mode = mode;
    if (mode === 'title' || mode === 'ending') {
      this.endRun();
      return;
    }
    if (!this.isActive) return;
    this.hints.clearWaiting();
    this.swing = null;
    this.flight = null;
    this.cardLeft = 0;
    this.view.prompt.value = null;
    if (mode === 'upgrade' || mode === 'map') {
      // The shop and the map belong to the first trip, so they are explained until the first flight is done.
      if (this.needs('flight')) {
        this.view.prompt.value = menuCard(mode, { line: mode });
        this.cardLeft = TUNING.menuSeconds;
      }
    }
    if (mode === 'cruise' && this.needs('flight')) this.flight = new FlightLesson(this.show);
  }

  /** The ship has just entered a system. */
  enterTransit(s: TransitState): void {
    this.transit = s;
    this.isHeld = false;
    this.wasDown = false;
    this.slowUsed = 0;
    if (!this.isActive) return;
    const bodies = this.needs('swing') && s.spec.nodeId === 0 ? lessonBodies(this.sim, s) : null;
    if (bodies) this.swing = new SwingLesson(this.sim, bodies, s, this.show);
    else offerStageHints(this.sim, s, this.offer);
    if (!this.saysGoodbye) return;
    this.saysGoodbye = false;
    this.view.prompt.value = goodbyeCard('arrived', { line: 'arrived' });
    this.cardLeft = TUNING.goodbyeSeconds;
  }

  /** Between reading the player's input and stepping the simulation. Changes `input` in place. */
  readTransit(s: TransitState, input: TransitInput): void {
    if (!this.isActive) return;
    if (this.view.assists.peek().toggleTether) input.anchor = this.toggled(s, input.anchor);
    this.swing?.input(s, input);
  }

  /** After each step. Returns true when the ship went back in time: draw it without interpolation. */
  afterTransit(s: TransitState): boolean {
    if (!this.isActive) return false;
    if (!this.swing) {
      if (this.isSlow(s)) this.slowUsed += DT;
      offerHeatHint(this.sim, s, this.offer);
      offerEventHints(s.events, this.offer);
      return false;
    }
    const rewound = this.swing.after(s);
    if (rewound) this.isHeld = false;
    if (this.swing.done) {
      this.finish('swing');
      this.swing = null;
    }
    return rewound;
  }

  /** After each step of the flight between stars. */
  afterCruise(s: CruiseState): void {
    if (!this.isActive) return;
    offerFlightHints(s, this.offer, this.flight === null);
    offerEventHints(s.events, this.offer);
    if (!this.flight) return;
    this.flight.after(s);
    if (!this.flight.done) return;
    this.flight = null;
    this.finish('flight');
    // The stage is about to change, so the last word is said in the next one.
    this.saysGoodbye = true;
  }

  /** Every frame in every mode except pause, with the real seconds it took: reading does not get faster. */
  frame(seconds: number): void {
    if (!this.isActive) return;
    this.swing?.frame(seconds);
    this.flight?.frame(seconds);
    if (this.cardLeft > 0) {
      this.cardLeft -= seconds;
      if (this.cardLeft <= 0) this.view.prompt.value = null;
    }
    this.hints.frame(seconds);
    if (this.view.hint.peek() !== this.hints.current) this.view.hint.value = this.hints.current;
  }

  /** Pace of game time, 0.5 to 1. Multiply the frame's seconds by it before running ticks. */
  pace(): number {
    const s = this.transit;
    if (!this.isActive || !s || (this.mode !== 'transit' && this.mode !== 'finale')) return 1;
    if (this.swing) return this.swing.pace(s);
    return this.isSlow(s) ? TUNING.slowPace : 1;
  }

  /** Reach of the path preview, seconds. */
  previewSeconds(base: number): number {
    return this.view.assists.peek().longPreview ? base * TUNING.longPreview : base;
  }

  /** Lessons speak every tick. The interface only hears about changes. */
  private readonly show = (next: Prompt | null): void => {
    const shown = this.view.prompt.peek();
    const isSame =
      next && shown
        ? (Object.keys(next) as (keyof Prompt)[]).every((key) => next[key] === shown[key])
        : next === shown;
    if (!isSame) this.view.prompt.value = next;
  };

  private readonly offer = (id: HintId, urgency: number): void => this.hints.offer(id, urgency);

  private needs(lesson: SchoolLesson): boolean {
    return !this.seen.get().lessons.has(lesson);
  }

  private finish(lesson: SchoolLesson): void {
    this.seen.update({ lessons: new Set([...this.seen.get().lessons, lesson]) });
  }

  private markHint(id: HintId): void {
    const hints = new Set([...this.seen.get().hints, id]);
    this.seen.update({ hints });
    this.view.seenHints.value = hints;
  }

  /** Turns presses into on and off. The anchor also counts as off once the simulation has let go by itself. */
  private toggled(s: TransitState, isDown: boolean): boolean {
    const letGo = s.events.some((e) => e.type === 'tetherRelease' && e.forced);
    if (letGo) this.isHeld = false;
    if (isDown && !this.wasDown) this.isHeld = !this.isHeld;
    this.wasDown = isDown;
    return this.isHeld;
  }

  /** The slow first swing of each system, for those who asked for it. */
  private isSlow(s: TransitState): boolean {
    if (!this.view.assists.peek().slowFirstSling || this.slowUsed > TUNING.slowSeconds)
      return false;
    if (s.tethers > 0 || s.mode !== ShipMode.Free) return false;
    const lead = TUNING.slowLead * C_SU * Math.tanh(s.w);
    return s.spec.bodies.some(
      ({ id, anchor }) =>
        anchor && distanceTo(this.sim, s, id) < anchor.ringRadius * s.stats.anchorRingMul + lead,
    );
  }
}
