/** Points out the moves of the ship while the player does not know them yet, then keeps quiet. */

import type { momentum } from '@/sim';

const TUNING = {
  /** How often each hint is given while the page is open. */
  times: 3,
  /** A move that the player has done so often needs no more prompts. */
  known: 2,
  /** Seconds without its reason after which a prompt may come again. The reason itself flickers. */
  gap: 0.6,
  /** Drills: slower than this the ship has stopped, cu/s. */
  stopped: 30,
  /** A stall takes away only so much, so a fast ship has done it when it lost this, cu/s. */
  braked: 150,
  /** A dodge that took away so much was against the slide, cu/s. */
  slide: 20,
  /** The nose is off to the side when at most this share of the travel is along it: 60 degrees and more. */
  aside: 0.5,
  /** The keel has pulled the ship round when it scrubbed so much, cu/s, beyond so much a second, cu/s². */
  thrown: { scrubbed: 25, beyond: 40 },
  /** Held so long with the nose off to the side, a drift is one, s. */
  drifted: 0.7,
};

type Event = Pick<momentum.FlightEvent, 'type' | 'removed'>;
type Ship = Pick<
  momentum.FlightState,
  'vx' | 'vy' | 'vz' | 'nose' | 'seconds' | 'scrubbed' | 'driftSeconds'
>;

/** One prompt that comes up at the moment of need, for as long as the need lasts. */
class Prompt {
  private given = 0;
  private done = 0;
  private quietFor = Number.POSITIVE_INFINITY;
  isUp = false;

  /** Returns true when it has just come up. */
  update(isNeeded: boolean, isReady: boolean, dt: number): boolean {
    let isNew = false;
    if (!isReady) this.isUp = false;
    else if (isNeeded && !this.isUp && this.quietFor > TUNING.gap) {
      isNew = this.isUp = this.given < TUNING.times && this.done < TUNING.known;
      if (isNew) this.given += 1;
    }
    this.quietFor = isNeeded ? 0 : this.quietFor + dt;
    if (this.quietFor > TUNING.gap) this.isUp = false;
    return isNew;
  }

  didIt(): void {
    this.done += 1;
  }

  newFlight(): void {
    this.isUp = false;
    this.quietFor = Number.POSITIVE_INFINITY;
  }
}

export class Coach {
  private readonly dodge = new Prompt();
  private readonly stall = new Prompt();
  private readonly told = {
    skim: 0,
    nearMiss: 0,
    mist: 0,
    dust: 0,
    stream: 0,
    glide: 0,
    bounce: 0,
  };
  /** Hints of any kind given in this flight. */
  shown = 0;

  newFlight(): void {
    this.shown = 0;
    this.dodge.newFlight();
    this.stall.newFlight();
  }

  /**
   * Which move to prompt for in this frame. A rock has the red ring, or the engine alone can no longer bring the
   * ship through the ring. The rock is the nearer danger.
   */
  prompt(
    isRocked: boolean,
    isTooLate: boolean,
    isReady: boolean,
    dt: number,
  ): 'dodge' | 'stall' | null {
    if (this.dodge.update(isRocked, isReady, dt)) this.shown += 1;
    if (this.stall.update(isTooLate && !this.dodge.isUp, isReady, dt)) this.shown += 1;
    return this.dodge.isUp ? 'dodge' : this.stall.isUp ? 'stall' : null;
  }

  /** The player has done one of the moves. */
  saw({ type }: Readonly<Event>): void {
    if (type === 'dodge') this.dodge.didIt();
    if (type === 'stall') this.stall.didIt();
  }

  /** Whether to say what a skim, a glide or a bounce did, that a close pass was not belly first, or what gas does. */
  explain(what: keyof Coach['told']): boolean {
    if (this.told[what] >= TUNING.times) return false;
    this.told[what] += 1;
    this.shown += 1;
    return true;
  }
}

const MOVES = ['follow', 'drift', 'stop', 'aside', 'slide', 'skim'] as const;

/** Moves to try in free flight. Each is ticked by doing it, in any order. */
export class Drills {
  /**
   * Throw the ship sideways against its keel, slide free of it, brake with a stall, do it again with the nose off to
   * the side, cut a slide with a dodge, get the charge back with the belly, and take a whole row of pickups from the
   * side, which is a course of its own.
   */
  readonly done = {
    follow: false,
    drift: false,
    stop: false,
    aside: false,
    slide: false,
    skim: false,
    row: false,
  };
  /** The speed as the last stall began. */
  private before = 0;
  /** The nose was off to the side of the travel then. */
  private wasAside = false;
  /** What the keel has scrubbed of late, and when and at what sum it was last read. */
  private brake = { seconds: 0, scrubbed: 0, recent: 0 };
  /** When the last drift with the nose off to the side began to count. */
  private slide = { from: 0 };

  /** After each step of the flight. Returns true when one was done just now. */
  see(events: readonly Event[], ship: Readonly<Ship>, isHanging: boolean): boolean {
    const { done } = this;
    const were = { ...done };
    const { vx, vy, vz, nose } = ship;
    const speed = Math.hypot(vx, vy, vz);
    const along = vx * nose[0] + vy * nose[1] + vz * nose[2];
    const isAside = Math.abs(along) < TUNING.aside * speed;
    const { brake, slide } = this;
    const { thrown } = TUNING;
    const { seconds, scrubbed } = ship;
    const isNew = seconds < brake.seconds;
    const more = scrubbed - brake.scrubbed - thrown.beyond * (seconds - brake.seconds);
    Object.assign(brake, {
      seconds,
      scrubbed,
      recent: isNew ? 0 : Math.max(0, brake.recent + more),
    });
    if (brake.recent >= thrown.scrubbed) done.follow = true;
    const isAhead = along >= TUNING.aside * speed;
    if (isAhead || ship.driftSeconds < slide.from) slide.from = ship.driftSeconds;
    if (ship.driftSeconds - slide.from >= TUNING.drifted) done.drift = true;
    for (const { type, removed = 0 } of events) {
      if (type === 'stall') {
        this.before = speed;
        this.wasAside = isAside;
      }
      if (type === 'dodge' && removed >= TUNING.slide) done.slide = true;
      if (type === 'skim') done.skim = true;
    }
    if (isHanging && (speed < TUNING.stopped || this.before - speed >= TUNING.braked)) {
      if (this.wasAside) done.aside = true;
      done.stop = true;
    }
    return MOVES.some((move) => done[move] !== were[move]);
  }
}
