/** Input for `ticks` consecutive ticks. */
export interface TapeRun<T> {
  ticks: number;
  input: T;
}
/** A recorded input sequence, run-length encoded. */
export type Tape<T> = TapeRun<T>[];

export class TapeRecorder<T extends object> {
  readonly tape: Tape<T> = [];

  push(input: T): void {
    const last = this.tape.at(-1);
    if (last && sameInput(last.input, input)) last.ticks++;
    else this.tape.push({ ticks: 1, input: { ...input } });
  }
}

export class TapePlayer<T extends object> {
  private run = 0;
  private used = 0;
  constructor(private readonly tape: Tape<T>) {}

  /** Writes the next tick's input into `out`. Returns false, leaving `out` alone, once the tape has ended. */
  read(out: T): boolean {
    let current = this.tape[this.run];
    while (current && this.used >= current.ticks) {
      this.run++;
      this.used = 0;
      current = this.tape[this.run];
    }
    if (!current) return false;
    this.used++;
    Object.assign(out, current.input);
    return true;
  }
}

function sameInput<T extends object>(a: T, b: T): boolean {
  return (Object.keys(b) as (keyof T)[]).every((key) => a[key] === b[key]);
}
