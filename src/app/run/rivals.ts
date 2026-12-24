import { mapOf } from '@/pieces';
import { crossing, ghosts, momentum, starRun } from '@/sim';
import type { Racer } from '@/ui/race/crossing';
import { arrivalOf } from '../crossing/next-star';
import { buildSystem, lineOf, type Rung, runTuning, setDown } from './session';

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
  rung: Rung;
  results: starRun.SectionResult[];
  /** The recorded flight through each system, by its place among the sections. */
  flights: ReadonlyMap<number, ghosts.GhostRun>;
}

/**
 * The game's own pilots fly every system by the lines that its map has for them, under the rules of the player. They
 * arrive on the computer's own mark. A crossing goes by the charge they left with. Their ship turns as their lines were
 * found for, and not as the pilot's keys or sliders have it: that difference alone can put a line into a star.
 */
export function flyCrew(plan: starRun.RunPlan): CrewRun[] {
  const tuning = runTuning();
  return TUNING.crew.flatMap(({ rung, name }) => {
    const results: starRun.SectionResult[] = [];
    const flights = new Map<number, ghosts.GhostRun>();
    for (const [i, section] of plan.sections.entries()) {
      if (section.type === 'crossing') {
        const turn = plan.sections[i + 1] ? plan.turnIn : 0;
        results.push(cross(section, results.at(-1)!.charge, turn));
        continue;
      }
      const hasCrossed = i > 0 || plan.opening !== undefined;
      const flown = flySystem(section, { rung, name }, tuning, hasCrossed);
      if (!flown) return [];
      results.push(flown.result);
      flights.set(i, flown.run);
    }
    return [{ name, rung, results, flights }];
  });
}

function flySystem(
  section: starRun.SystemSection,
  { rung, name }: Pick<CrewRun, 'rung' | 'name'>,
  tuning: momentum.FlightTuning,
  hasCrossed: boolean,
): { result: starRun.SectionResult; run: ghosts.GhostRun } | null {
  const line = lineOf(section, rung);
  if (!line) return null;
  const leg = buildSystem(section);
  const shell = hasCrossed && arrivalOf(leg);
  const mark = shell ? crossing.lockedMark(crossing.newApproach(shell)) : undefined;
  const flight = setDown(leg, tuning, mark);
  const pilot = momentum.linePilot(line);
  const { map, version } = section;
  const seed = String(mapOf(map)?.seeds?.[0] ?? 1);
  const recorder = new ghosts.FlightRecorder(flight, { kind: map, id: seed, version, options: {} });
  while (flight.outcome === null && flight.seconds < TUNING.longest) {
    const input = ghosts.roundInput(pilot(flight), tuning);
    momentum.stepFlight(flight, input, TUNING.step);
    recorder.step(input);
  }
  const { outcome, seconds, charge } = flight;
  const run = recorder.finish({ name, rung, when: 0 });
  if (outcome !== 'arrived' || !run) return null;
  return { result: { type: 'system', seconds, galaxy: { years: 0, seconds }, charge }, run };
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
  // Both boards go by the clock that the race goes by, so what lies between them is this crossing alone.
  const shipTo = (parts: readonly starRun.SectionResult[]) =>
    parts.reduce((sum, { seconds }) => sum + seconds, 0);
  const racer = (name: string, results: readonly starRun.SectionResult[], aboard: number) => ({
    ...{ name, isYou: false },
    gate: shipTo(results.slice(0, flown)),
    arrival: shipTo(results.slice(0, flown)) + aboard,
  });
  const other = ({ name, results }: Pick<CrewRun, 'name' | 'results'>) =>
    racer(name, results, results[flown]!.seconds);
  return [
    { ...racer('You', run.results, run.crossing!.aboard + starRun.turnAhead(run)), isYou: true },
    ...crew.map(other),
    ...(before ? [other({ name: 'Last time', results: [...before] })] : []),
  ];
}
