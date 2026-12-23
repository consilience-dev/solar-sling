import type { Control, Stop } from '@/ui/tutorial/model';

const TUNING = {
  /** A press counts from this long after the game stopped, real seconds, so nobody skips by reflex. */
  minSeconds: 0.35,
  /** Steering has no press to wait for: moving counts from here on. */
  minSteerSeconds: 0.8,
};

/** What the halt needs to know about the player's devices. */
export interface Asked {
  /** True while the player uses the control, or has tapped it since the last tick. Uses nothing up. */
  asks(control: Control): boolean;
  /** The game stops here. */
  beginStop(): void;
  /** Forgets presses that were not read. What is still held stays held. */
  dropTaps(): void;
  /** The same, for presses that were meant for a button on the screen and must never reach the ship. */
  swallowTaps(): void;
}

/** How the ship is flown at the moment a lesson stops the game. */
export interface Grip {
  /** Holding on means something in this stage, so nobody should have to let go to read on. */
  hasLine: boolean;
  /** One press holds on and the next lets go, so letting go is a press as well. */
  isToggle: boolean;
}

/** What the player can do to end a stop, apart from pressing on. */
export type Answer = Exclude<Stop['until'], 'next'>;

const PRESSES: ReadonlySet<Stop['until']> = new Set<Stop['until']>([
  'anchor',
  'letGo',
  'boost',
  'dodge',
]);

/**
 * Stops the game for as long as it takes to understand one thing. Lessons hand it one stop or several in a row;
 * the game does not advance while `current` is set, and the input that ends a stop is the first one the ship gets.
 */
export class Halt {
  current: Stop | null = null;
  private waiting: Stop[] = [];
  private age = 0;
  /** The control was up at some moment since the stop began, so a press now is a new one. */
  private isFresh = false;
  private grip: Grip = { hasLine: false, isToggle: false };

  constructor(private readonly onChange: (stop: Stop | null) => void) {}

  /** True while a press belongs to the ship although the game stands still. */
  get wantsControl(): boolean {
    return this.current !== null && this.current.until !== 'next';
  }

  begin(stops: readonly Stop[], devices: Asked, grip: Grip): void {
    this.grip = grip;
    this.waiting.push(...stops);
    if (!this.current) this.advance(devices);
  }

  /** The player pressed on. */
  next(devices: Asked): void {
    if (!this.current || this.age < TUNING.minSeconds) return;
    devices.swallowTaps();
    this.advance(devices);
  }

  /** Goes on without the action. What else the same lesson has to say goes with it. */
  skip(devices: Asked): void {
    this.waiting = [];
    if (!this.current) return;
    devices.swallowTaps();
    this.advance(devices);
  }

  clear(): void {
    this.waiting = [];
    this.set(null);
  }

  /**
   * Every frame while the game stands still, with the real seconds it took. Returns what the player did when
   * that ended the stop. A press is used up by the frame that sees it: nothing reads the controls meanwhile, so
   * it would count again in every later frame, and reach the ship in the end.
   */
  frame(seconds: number, devices: Asked): Answer | null {
    const { current } = this;
    if (!current) return null;
    this.age += seconds;
    const { until } = current;
    if (until === 'next') {
      devices.swallowTaps();
      return null;
    }
    if (!this.isAnswered(until, devices)) {
      devices.dropTaps();
      return null;
    }
    // The press that ended the stop is the first one the ship gets, unless more is said before it flies on.
    if (this.waiting.length > 0 || this.endsUp(until)) devices.dropTaps();
    this.advance(devices);
    return until;
  }

  private isAnswered(until: Answer, devices: Asked): boolean {
    const isUsed = devices.asks(until === 'letGo' ? 'anchor' : until);
    if (this.endsUp(until)) return !isUsed && this.age >= TUNING.minSeconds;
    if (!PRESSES.has(until)) return isUsed && this.age >= TUNING.minSteerSeconds;
    if (!isUsed) this.isFresh = true;
    return isUsed && this.isFresh && this.age >= TUNING.minSeconds;
  }

  /** The stop ends with the key up, not with a press. */
  private endsUp(until: Answer): boolean {
    return until === 'letGo' && !this.grip.isToggle;
  }

  private advance(devices: Asked): void {
    const stop = this.waiting.shift() ?? null;
    // Pressing a button to go on would let go of the line. The player takes hold again instead.
    const { hasLine, isToggle } = this.grip;
    const isHolding = hasLine && !isToggle && stop?.until === 'next' && devices.asks('anchor');
    if (stop) devices.beginStop();
    this.set(stop && isHolding ? { ...stop, until: 'anchor' } : stop);
  }

  private set(stop: Stop | null): void {
    this.age = 0;
    this.isFresh = false;
    if (this.current === stop) return;
    this.current = stop;
    this.onChange(stop);
  }
}
