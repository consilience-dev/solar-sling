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
  /** Forgets everything held. */
  reset(): void;
}

const PRESSES: ReadonlySet<Stop['until']> = new Set<Stop['until']>(['anchor', 'boost', 'dodge']);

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
  /** Holding on means something in this stage, so nobody should have to let go to read on. */
  private hasLine = false;

  constructor(private readonly onChange: (stop: Stop | null) => void) {}

  /** True while a press belongs to the ship although the game stands still. */
  get wantsControl(): boolean {
    return this.current !== null && this.current.until !== 'next';
  }

  begin(stops: readonly Stop[], devices: Asked, hasLine: boolean): void {
    this.hasLine = hasLine;
    this.waiting.push(...stops);
    if (!this.current) this.advance(devices);
  }

  /** The player pressed on. */
  next(devices: Asked): void {
    if (this.current && this.age >= TUNING.minSeconds) this.advance(devices);
  }

  /** Goes on without the action. What else the same lesson has to say goes with it. */
  skip(devices: Asked): void {
    this.waiting = [];
    if (this.current) this.advance(devices);
  }

  clear(): void {
    this.waiting = [];
    this.set(null);
  }

  /** Every frame while the game stands still, with the real seconds it took. */
  frame(seconds: number, devices: Asked): void {
    const { current } = this;
    if (!current) return;
    this.age += seconds;
    if (current.until === 'next') return;
    const { until } = current;
    if (until === 'letGo') {
      if (!devices.asks('anchor') && this.age >= TUNING.minSeconds) this.advance(devices);
      return;
    }
    const isUsed = devices.asks(until);
    if (!PRESSES.has(until)) {
      if (isUsed && this.age >= TUNING.minSteerSeconds) this.advance(devices);
      return;
    }
    if (!isUsed) this.isFresh = true;
    else if (this.isFresh && this.age >= TUNING.minSeconds) this.advance(devices);
  }

  private advance(devices: Asked): void {
    const stop = this.waiting.shift() ?? null;
    // Pressing a button to go on would let go of the line. The player takes hold again instead.
    const isHolding = this.hasLine && stop?.until === 'next' && devices.asks('anchor');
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
