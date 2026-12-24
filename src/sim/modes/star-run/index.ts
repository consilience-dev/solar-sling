import {
  type Approach,
  type ArrivalShell,
  type Crossing,
  type CrossingState,
  crossingAt,
  type Drive,
  lockedMark,
  type Mark,
  newApproach,
  newCrossingState,
  planCrossing,
} from '../../crossing/index';

/**
 * A run through the stars: systems to fly and the crossings between them, as one race on two clocks. It knows no
 * system by name and flies none: whoever starts the run builds each map and hands over the flight in it. All that a
 * run has done is on the `StarRun`, so that several pilots can fly one at once.
 */

/** Plain data, and still the same after a trip through JSON. */
export interface RunPlan {
  /** Ghosts and times belong to one version of one run. */
  id: string;
  version: number;
  sections: Section[];
  /** The run begins on the way into its first system. Without it, at the start of that map. */
  opening?: Opening;
  /**
   * A ship arrives tail first. For so long it turns, and the crossing ends when the hands get it, at the very start of
   * the system: s. So one line through a system takes one time, in a run or out of one. 0 if left out.
   */
  turnIn?: number;
}
/** The end of a crossing that nobody flew. No clock counts it, so it is the same for every pilot. */
export interface Opening {
  lightYears: number;
  charge: number;
  /** The run begins so long before the arrival, s on the ship's clock. */
  seconds: number;
}
export type Section = SystemSection | CrossingSection;
export interface SystemSection {
  type: 'system';
  /** Which map, and the version of it that the run was made for. */
  map: string;
  version: number;
  /**
   * The line of the map that a pilot of the crew flies, where it is not the one of its own name. A map's lines are
   * ranked by the time to its gate, and a run by all of it.
   */
  lines?: Readonly<Record<string, string>>;
}
export interface CrossingSection {
  type: 'crossing';
  lightYears: number;
  /** The name of the star it ends at. */
  to: string;
}

/** What a run reads of the flight through a system, whichever mode flies it. */
export interface SystemFlight {
  /** Flown so far. */
  readonly seconds: number;
  /** What going back has cost on top, where a mode has that. */
  readonly penalty?: number;
  /** Held now, in units of the gate's mark. */
  readonly charge: number;
  /** Null while flying. */
  readonly outcome: string | null;
}

/**
 * The galaxy's clock in two parts, since their sum is too large to keep the hundredths of a second: the years that
 * light takes for the crossings, and the seconds beyond them.
 */
export interface GalaxyTime {
  years: number;
  seconds: number;
}

export interface SectionResult {
  type: Section['type'];
  /** On the ship's clock. */
  seconds: number;
  galaxy: GalaxyTime;
  /** Held as the ship left the system, or as it set out on the crossing. */
  charge: number;
  /** For a crossing. */
  topLevel?: number;
  /** For a crossing to a system with a choice of where to arrive. */
  mark?: Mark;
  markAt?: number;
}

/** Where a crossing arrived, and how long before that the pilot last moved the mark, s. */
export interface Arrival {
  mark: Mark;
  markAt: number;
}

export interface StarRun {
  readonly plan: RunPlan;
  readonly drive: Drive | undefined;
  /** Of the sections flown to their end, in order. The one being flown is the next. */
  results: SectionResult[];
  /** The flight through the system now flown. Null in a crossing, and while a system is waited for. */
  system: SystemFlight | null;
  /** The crossing now flown, or the last one once the run is over, so that its picture stays. */
  crossing: Crossing | null;
  /** s since the drive lit, and that moment. */
  crossed: number;
  moment: CrossingState;
  /** Where this crossing will arrive. Null when the system ahead gives no choice. */
  approach: Approach | null;
  /** Where the opening arrived. Null until it has, and when the plan has none or it gave no choice. */
  opened: Arrival | null;
  /** A section was flown again: no best and no ghost comes from this run. */
  isPractice: boolean;
}

/** Why a list of sections cannot be flown, or null. For a run that comes from somewhere else. */
export function problemOf({ sections, opening }: RunPlan): string | null {
  if (sections.length === 0) return 'A run needs a section';
  if (opening && !(opening.lightYears > 0 && opening.charge > 0 && opening.seconds > 0))
    return 'An opening needs a distance, a charge and a time';
  for (const [i, section] of sections.entries()) {
    // The drive holds enough for one crossing, and only a star fills it.
    const wanted = i % 2 === 0 ? 'system' : 'crossing';
    if (section.type !== wanted) return `Section ${i + 1} must be a ${wanted}`;
    if (section.type === 'crossing' && !(section.lightYears > 0 && section.lightYears < Infinity))
      return `Section ${i + 1} needs a distance`;
  }
  return null;
}

/** In its opening, or at the start of its first system, which `enterSystem` hands over. */
export function createRun(plan: RunPlan, drive?: Drive): StarRun {
  const problem = problemOf(plan);
  if (problem) throw new RangeError(problem);
  const run: StarRun = {
    ...{ plan, drive, results: [], system: null, crossing: null, crossed: 0 },
    ...{ moment: newCrossingState(), approach: null, opened: null, isPractice: false },
  };
  const { opening } = plan;
  if (opening) setOut(run, planCrossing(opening.lightYears, opening.charge, drive));
  return run;
}

/** s that the crossing now flown goes on after the arrival, until the hands get the ship. None where the run ends. */
export const turnAhead = (run: StarRun): number =>
  run.crossing && awaitedSystem(run) ? (run.plan.turnIn ?? 0) : 0;

/** s until the hands get a ship that has arrived and is still turning. 0 at any other time. */
export const turnLeft = (run: StarRun): number =>
  run.crossing && run.moment.part === 'arrived'
    ? Math.max(0, run.crossing.aboard + turnAhead(run) - run.crossed)
    : 0;

/** On the way into the first system. Both clocks stand at 0 until the ship is there. */
export const isOpening = (run: StarRun): boolean =>
  run.crossing !== null && run.results.length === 0;

export const isOver = (run: StarRun): boolean => run.results.length === run.plan.sections.length;

/** The section being flown, or null after the last. */
export const sectionOf = (run: StarRun): Section | null =>
  run.plan.sections[run.results.length] ?? null;

/**
 * The next system that has no flight yet, or null. In a crossing it is the one ahead, so its map can be fetched and
 * built on the way. The clocks stand still if the ship gets there first.
 */
export function awaitedSystem(run: StarRun): SystemSection | null {
  if (run.system) return null;
  const { sections } = run.plan;
  return sections.slice(run.results.length).find((s) => s.type === 'system') ?? null;
}

/** The ship is in its system: `flight` is at its start. */
export function enterSystem(run: StarRun, flight: SystemFlight): void {
  if (sectionOf(run)?.type !== 'system' || isOpening(run))
    throw new Error('The run is not at a system');
  run.system = flight;
  run.crossing = null;
}

/** The system ahead can be entered anywhere on `shell`. Call it as a crossing begins; the marks are moved on the run. */
export function approach(run: StarRun, shell: ArrivalShell): void {
  if (!isUnderway(run) && !isOpening(run)) throw new Error('The run is not in a crossing');
  run.approach = newApproach(shell);
}

/**
 * Follows the run for `dt` seconds of the ship's clock. In a system the page steps the flight itself, before this.
 * Returns whether a section has ended, or the opening.
 */
export function stepRun(run: StarRun, dt: number): boolean {
  if (run.system) return run.system.outcome !== null && leaveSystem(run, run.system);
  if (!run.crossing || !(isUnderway(run) || isOpening(run))) return false;
  const seconds = run.crossing.aboard + turnAhead(run);
  run.crossed = Math.min(seconds, run.crossed + dt);
  crossingAt(run.crossing, run.crossed, run.moment);
  if (run.crossed < seconds) return false;
  const { behindLight, lightYears, charge, topLevel } = run.crossing;
  // The turn takes as long on both clocks.
  const galaxy = { years: lightYears, seconds: behindLight + turnAhead(run) };
  const { approach } = run;
  const arrival = approach && { mark: lockedMark(approach), markAt: approach.setAt };
  if (isOpening(run)) {
    run.opened = arrival;
    run.crossing = null;
    return true;
  }
  run.results.push({ type: 'crossing', seconds, galaxy, charge, topLevel, ...arrival });
  return true;
}

const clockOf = ({ seconds, penalty = 0 }: SystemFlight): number => seconds + penalty;

function leaveSystem(run: StarRun, flight: SystemFlight): true {
  const { charge } = flight;
  const seconds = clockOf(flight);
  run.system = null;
  run.results.push({ type: 'system', seconds, galaxy: { years: 0, seconds }, charge });
  const next = sectionOf(run);
  if (next?.type === 'crossing') setOut(run, planCrossing(next.lightYears, charge, run.drive));
  return true;
}

function setOut(run: StarRun, crossing: Crossing): void {
  const isAgain = run.crossing === crossing;
  run.crossing = crossing;
  const { opening } = run.plan;
  run.crossed = isOpening(run) && opening ? Math.max(0, crossing.aboard - opening.seconds) : 0;
  crossingAt(crossing, run.crossed, run.moment);
  // The same crossing again keeps its choice of arrivals, and another one is told its own.
  run.approach = isAgain && run.approach ? newApproach(run.approach.shell) : null;
}

/**
 * Back to the start of the section being flown. A system is then waited for again. In the opening nothing has been
 * flown yet, so it only begins again.
 */
export function restartSection(run: StarRun): void {
  if (isOver(run)) return;
  if (isOpening(run)) {
    setOut(run, run.crossing!);
    return;
  }
  run.isPractice = true;
  run.system = null;
  if (run.crossing && sectionOf(run)?.type === 'crossing') setOut(run, run.crossing);
}

/** The ship's clock now, s. Added up from whole sections, so that no small steps pile up in it. */
export function shipClock(run: StarRun): number {
  const flown = run.results.reduce((sum, r) => sum + r.seconds, 0);
  if (run.system) return flown + clockOf(run.system);
  return flown + (isUnderway(run) ? run.crossed : 0);
}

/** The galaxy's clock now. In a crossing all of it is in the years, until the arrival splits it. */
export function galaxyClock(run: StarRun): GalaxyTime {
  const now = { years: 0, seconds: run.system ? clockOf(run.system) : 0 };
  for (const { galaxy } of run.results) {
    now.years += galaxy.years;
    now.seconds += galaxy.seconds;
  }
  if (isUnderway(run)) {
    now.years += run.moment.yearsOutside;
    now.seconds += Math.max(0, run.crossed - run.crossing!.aboard);
  }
  return now;
}

const isUnderway = (run: StarRun): boolean =>
  run.crossing !== null && sectionOf(run)?.type === 'crossing';
