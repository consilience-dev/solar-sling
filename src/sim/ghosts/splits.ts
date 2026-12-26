import type { Flight } from '../momentum/step';
import type { FlightLeg } from '../momentum/types';
import type { GhostRun } from './types';
import { clockAt } from './units';

/** Splits of a flight through an open system: the moments at which its charge passed a mark, and the gate. */

const TUNING = {
  /** In hundredths of what the gate asks for. From there on each doubling is a level of the crossing. */
  marks: [25, 50, 75, 100, 200, 400, 800],
  open: 100,
};

/** What a mark is called on the page. */
const NAMES: Readonly<Record<number, string>> = {
  25: 'Quarter charge',
  50: 'Half charge',
  75: 'Three quarters',
  100: 'Gate open',
};

/** A system has a star to charge at, and a course of rings has none. */
export const isSystem = ({ gates }: Readonly<Pick<FlightLeg, 'gates'>>): boolean =>
  gates.some(({ light }) => light !== undefined);

/** The marks that the charge has passed on its way from one amount to another, before a gate that asks for so much. */
export const marksBetween = (from: number, to: number, asks = 1): number[] =>
  TUNING.marks.filter(
    (mark) => mark * asks > from * TUNING.open && mark * asks <= to * TUNING.open,
  );

export const markName = (mark: number): string =>
  NAMES[mark] ?? `Charge \u00d7${mark / TUNING.open}`;

/** The charge as a run keeps it, in hundredths. */
export const chargeOf = ({ charge }: Readonly<Pick<Flight, 'charge'>>): number =>
  Math.round(charge * TUNING.open);

export interface Split {
  name: string;
  /** On the clock. */
  seconds: number;
}

/** What the clock showed when a run passed a mark, or null if it never did. */
export function markAt(run: Readonly<GhostRun>, mark: number): number | null {
  const passed = run.events.find(({ name, index }) => name === 'charge' && index === mark);
  return passed ? clockAt(run, passed.step) : null;
}

/** Every split of a run in order, the gate last. */
export function splitsOf(run: Readonly<GhostRun>): Split[] {
  const splits: Split[] = [];
  for (const mark of TUNING.marks) {
    const seconds = markAt(run, mark);
    if (seconds !== null) splits.push({ name: markName(mark), seconds });
  }
  if (run.events.some(({ name }) => name === 'arrive'))
    splits.push({ name: 'Through the gate', seconds: clockAt(run) });
  return splits;
}
