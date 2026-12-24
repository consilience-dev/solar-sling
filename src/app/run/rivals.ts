import { fetchedMap } from '@/pieces';
import { crossing, ghosts, momentum, starRun } from '@/sim';
import type { Racer } from '@/ui/race/crossing';
import { arrivalOf } from '../crossing/next-star';
import { buildSystem, setDown } from './session';

const TUNING = {
  step: 1 / 120,
  /** A pilot that is not at the gate by then never comes, s. */
  longest: 120,
  crew: [
    { rung: 'legend', name: 'Legend' },
    { rung: 'ace', name: 'Ace' },
    { rung: 'pilot', name: 'Pilot' },
    { rung: 'cadet', name: 'Cadet' },
  ] as const,
};

/** Somebody's flight of a run, as far as it goes. */
export interface CrewRun {
  name: string;
  results: starRun.SectionResult[];
}

/**
 * The game's own pilots fly every system by the lines that its map has for them, under the rules of the player. They
 * arrive on the computer's own mark. A crossing goes by the charge they left with.
 */
export function flyCrew(plan: starRun.RunPlan, tuning: momentum.FlightTuning): CrewRun[] {
  return TUNING.crew.flatMap(({ rung, name }) => {
    const results: starRun.SectionResult[] = [];
    for (const [i, section] of plan.sections.entries()) {
      const result =
        section.type === 'system'
          ? flySystem(section, rung, tuning, results.length > 0 || plan.opening !== undefined)
          : cross(section, results.at(-1)!.charge, plan.sections[i + 1] ? plan.turnIn : 0);
      if (!result) return [];
      results.push(result);
    }
    return [{ name, results }];
  });
}

function flySystem(
  section: starRun.SystemSection,
  rung: (typeof TUNING.crew)[number]['rung'],
  tuning: momentum.FlightTuning,
  hasCrossed: boolean,
): starRun.SectionResult | null {
  const line = fetchedMap(section.map)?.lines?.()[rung];
  if (!line) return null;
  const leg = buildSystem(section);
  const shell = hasCrossed && arrivalOf(leg);
  const mark = shell ? crossing.lockedMark(crossing.newApproach(shell)) : undefined;
  const flight = setDown(leg, tuning, mark);
  const pilot = momentum.linePilot(line);
  while (flight.outcome === null && flight.seconds < TUNING.longest)
    momentum.stepFlight(flight, ghosts.roundInput(pilot(flight), tuning), TUNING.step);
  const { outcome, seconds, charge } = flight;
  if (outcome !== 'arrived') return null;
  return { type: 'system', seconds, galaxy: { years: 0, seconds }, charge };
}

function cross(
  { lightYears }: starRun.CrossingSection,
  charge: number,
  turn = 0,
): starRun.SectionResult {
  const { aboard, behindLight, topLevel } = crossing.planCrossing(lightYears, charge);
  const galaxy = { years: lightYears, seconds: behindLight + turn };
  return { type: 'crossing', seconds: aboard + turn, charge, topLevel, galaxy };
}

/**
 * Everybody on the two boards of the crossing that the run is in: the pilot, the crew, and the pilot's own last run.
 * The years are the same for all, so the order to the gate goes by the seconds beyond them.
 */
export function racersOf(
  run: starRun.StarRun,
  crew: readonly CrewRun[],
  before: readonly starRun.SectionResult[] | null,
): Racer[] {
  const flown = run.results.length;
  const racer = (name: string, results: readonly starRun.SectionResult[], aboard: number) => ({
    ...{ name, isYou: false },
    gate: results.slice(0, flown).reduce((sum, { galaxy }) => sum + galaxy.seconds, 0),
    arrival: results.slice(0, flown).reduce((sum, { seconds }) => sum + seconds, 0) + aboard,
  });
  const other = ({ name, results }: CrewRun) => racer(name, results, results[flown]!.seconds);
  return [
    { ...racer('You', run.results, run.crossing!.aboard + starRun.turnAhead(run)), isYou: true },
    ...crew.map(other),
    ...(before ? [other({ name: 'Last time', results: [...before] })] : []),
  ];
}
