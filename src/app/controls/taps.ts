/**
 * The keys as the flight sees them. The model finds a press by comparing two of its steps, so a key that goes
 * down and up between two frames would be lost. Here every change waits for a step of its own.
 */
export class Taps {
  private readonly held = new Set<string>();
  private readonly waiting = new Map<string, boolean[]>();

  /** The keys held in this step of the model. */
  get keys(): ReadonlySet<string> {
    return this.held;
  }

  change(code: string, isDown: boolean): void {
    const queue = this.waiting.get(code) ?? [];
    if ((queue.at(-1) ?? this.held.has(code)) === isDown) return;
    queue.push(isDown);
    this.waiting.set(code, queue);
  }

  /** Before each step of the model: takes one change of each key. */
  step(): void {
    for (const [code, queue] of this.waiting) {
      if (queue.shift()) this.held.add(code);
      else this.held.delete(code);
      if (queue.length === 0) this.waiting.delete(code);
    }
  }

  /** While nothing flies: takes every change at once, so that no old tap is flown later. */
  settle(): void {
    while (this.waiting.size > 0) this.step();
  }

  clear(): void {
    this.held.clear();
    this.waiting.clear();
  }
}
