/** Points out the moves of the ship while the player does not know them yet, then keeps quiet. */

import type { momentum } from '@/sim';
import type { SlingOffer } from './adapter';

const TUNING = {
  /** How often each hint is given while the page is open. */
  times: 3,
  /** A move that the player has done so often needs no more prompts. */
  known: 2,
  /** Seconds without its reason after which a prompt goes, and after which it may come again as a new one. */
  gone: 0.3,
  gap: 0.6,
  /** A new pilot who holds the engine on so long, s, and flies faster than this, cu/s, is told to let go. */
  held: 3,
  fast: 350,
  /** After so long in a stream with the engine on, s, the gas holds the ship. */
  caught: 2,
  /** Drills: slower than this the ship has stopped, cu/s. */
  stopped: 30,
  /** A stall takes away only so much, so a fast ship has done it when it lost this, cu/s. */
  braked: 150,
  /** A dodge that took away so much was against the slide, cu/s. */
  slide: 20,
  /** The nose is off to the side when at most this share of the travel is along it: 60 degrees and more. */
  aside: 0.5,
  /** Held so long, a swing on the sling is one, s. */
  swung: 0.7,
};

type Event = Pick<momentum.FlightEvent, 'type' | 'removed' | 'cause'>;
type Ship = Pick<momentum.FlightState, 'vx' | 'vy' | 'vz' | 'nose' | 'slingSeconds'>;

/** One prompt that comes up at the moment of need, for as long as the need lasts. */
class Prompt {
  private given = 0;
  private done = 0;
  private quietFor = Number.POSITIVE_INFINITY;
  /** It has been given for the need that there is, which may flicker. */
  private isOpen = false;
  isUp = false;

  /** Returns true when it has just come up. */
  update(isNeeded: boolean, isReady: boolean, dt: number): boolean {
    let isNew = false;
    if (this.quietFor > TUNING.gap) this.isOpen = false;
    if (isNeeded && isReady && !this.isOpen && this.quietFor > TUNING.gap) {
      isNew = this.isOpen = this.given < TUNING.times && this.done < TUNING.known;
      if (isNew) this.given += 1;
    }
    this.quietFor = isNeeded ? 0 : this.quietFor + dt;
    if (!isReady) this.isOpen = false;
    this.isUp = this.isOpen && this.quietFor <= TUNING.gone;
    return isNew;
  }

  didIt(): void {
    this.done += 1;
  }

  newFlight(): void {
    this.isUp = this.isOpen = false;
    this.quietFor = Number.POSITIVE_INFINITY;
  }
}

type Gas = 'stream' | 'dust' | 'mist' | 'top';

/** What can be prompted for. */
export type Move = 'dodge' | 'stall' | 'sling' | 'costlySling';

export class Coach {
  private readonly dodge = new Prompt();
  private readonly stall = new Prompt();
  private readonly sling = new Prompt();
  /** Seconds that the engine has been on without a break. */
  private thrust = 0;
  private hasSaidLetGo = false;
  /** The kinds of gas that this flight has met. */
  private readonly gases = new Set<Gas>();
  /** Seconds for which a stream has held the ship against its engine. */
  private caught = 0;
  private readonly told = {
    skim: 0,
    nearMiss: 0,
    mist: 0,
    dust: 0,
    top: 0,
    stream: 0,
    glide: 0,
    bounce: 0,
    break: 0,
    parted: 0,
    landing: 0,
    letGo: 0,
    charge: 0,
    flyFree: 0,
    caught: 0,
  };
  /** Hints of any kind given in this flight. */
  shown = 0;
  /** In a lesson only its own words are said. What is held back then is still to be said on another course. */
  isQuiet = false;

  newFlight(): void {
    this.shown = 0;
    this.thrust = this.caught = 0;
    this.hasSaidLetGo = false;
    this.gases.clear();
    this.dodge.newFlight();
    this.stall.newFlight();
    this.sling.newFlight();
  }

  /**
   * Which move to prompt for in this frame. A rock has the red ring, or the ship can no longer be steered through the
   * ring. The rock is the nearer danger. A ship with a sling turns on it, so that comes before a stall. Where
   * its line would pay out, the turn costs speed.
   */
  prompt(
    { isRocked, isTooLate }: Readonly<{ isRocked: boolean; isTooLate: boolean }>,
    { hasDodge, line }: Readonly<{ hasDodge: boolean; line: SlingOffer }>,
    dt: number,
  ): Move | null {
    if (this.isQuiet) return null;
    const { dodge, sling, stall } = this;
    if (dodge.update(isRocked, hasDodge, dt)) this.shown += 1;
    const isLate = isTooLate && !dodge.isUp;
    if (sling.update(isLate, line !== null, dt)) this.shown += 1;
    if (stall.update(isLate && line === null, hasDodge, dt)) this.shown += 1;
    if (dodge.isUp) return 'dodge';
    if (sling.isUp) return line === 'pays' ? 'costlySling' : 'sling';
    return stall.isUp ? 'stall' : null;
  }

  /** Whether to say now that the engine should go off: once in a flight, when it was on for long and the ship is fast. */
  letGo(isThrusting: boolean, speed: number, dt: number, canShow = true): boolean {
    if (this.isQuiet) return false;
    this.thrust = isThrusting ? this.thrust + dt : 0;
    if (this.hasSaidLetGo || this.thrust < TUNING.held || speed <= TUNING.fast || !canShow)
      return false;
    this.hasSaidLetGo = true;
    return this.explain('letGo');
  }

  /** Whether to say now what the gas round the ship does: once in a flight for each kind. */
  meetsGas(gas: Gas): boolean {
    if (this.gases.has(gas)) return false;
    this.gases.add(gas);
    return this.explain(gas);
  }

  /** Whether to say now how to get out of a stream: once each time that it holds the ship. */
  heldByGas(isHeld: boolean, dt: number, canShow = true): boolean {
    const before = this.caught;
    const isDue = before < TUNING.caught && before + dt >= TUNING.caught;
    // While another line is up it waits.
    if (isHeld && isDue && !canShow) return false;
    this.caught = isHeld ? before + dt : 0;
    return isHeld && isDue && this.explain('caught');
  }

  /** The player has done one of the moves. */
  saw({ type }: Readonly<Event>): void {
    if (type === 'dodge') this.dodge.didIt();
    if (type === 'stall') this.stall.didIt();
    if (type === 'sling') this.sling.didIt();
  }

  /**
   * Whether to say what a skim, a glide or a bounce did, that a close pass was not belly first, what gas does, what
   * a broken rock gives, why a line parted, how to land on the surface ahead, to let go of the engine, or how
   * to charge, to fly free and to get out of a stream.
   */
  explain(what: keyof Coach['told']): boolean {
    if (this.isQuiet || this.told[what] >= TUNING.times) return false;
    this.told[what] += 1;
    this.shown += 1;
    return true;
  }
}

const MOVES = ['swing', 'stop', 'aside', 'slide', 'skim'] as const;

/** Moves to try in free flight. Each is ticked by doing it, in any order. */
export class Drills {
  /**
   * Swing on the sling, brake with a stall, do it again with the nose off to the side, cut a slide with a dodge, get the charge back with the belly, and take a whole row of pickups from the
   * side, which is a course of its own.
   */
  readonly done = {
    swing: false,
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
  /** Seconds on the sling as the last throw began. */
  private threw = 0;

  /** After each step of the flight. Returns true when one was done just now. */
  see(events: readonly Event[], ship: Readonly<Ship>, isHanging: boolean): boolean {
    const { done } = this;
    const were = { ...done };
    const { vx, vy, vz, nose } = ship;
    const speed = Math.hypot(vx, vy, vz);
    const along = vx * nose[0] + vy * nose[1] + vz * nose[2];
    const isAside = Math.abs(along) < TUNING.aside * speed;
    for (const { type, removed = 0, cause } of events) {
      if (type === 'stall') {
        this.before = speed;
        this.wasAside = isAside;
      }
      if (type === 'dodge' && removed >= TUNING.slide) done.slide = true;
      if (type === 'skim') done.skim = true;
      if (type === 'sling') this.threw = ship.slingSeconds;
      if (type === 'slingEnd' && cause === 'release')
        done.swing ||= ship.slingSeconds - this.threw >= TUNING.swung;
    }
    if (isHanging && (speed < TUNING.stopped || this.before - speed >= TUNING.braked)) {
      if (this.wasAside) done.aside = true;
      done.stop = true;
    }
    return MOVES.some((move) => done[move] !== were[move]);
  }
}
