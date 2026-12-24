import { fetchedMap } from '@/pieces';
import { crossing, ghosts, momentum, type starRun } from '@/sim';
import type { Racer } from '@/ui/race/crossing';
import { buildSystem } from './session';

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

/** When somebody came to the gate, and with how much charge. */
export interface GateTime {
  name: string;
  seconds: number;
  charge: number;
}

/** The game's own pilots fly the system by the lines that its map has for them, under the rules of the player. */
export function flyCrew(
  section: starRun.SystemSection,
  tuning: momentum.FlightTuning,
  rapidity: number,
): GateTime[] {
  const lines = fetchedMap(section.map)?.lines?.();
  if (!lines) return [];
  return TUNING.crew.flatMap(({ rung, name }) => {
    const flight = momentum.createFlight(buildSystem(section), rapidity, tuning);
    const pilot = momentum.linePilot(lines[rung]);
    while (flight.outcome === null && flight.seconds < TUNING.longest)
      momentum.stepFlight(flight, ghosts.roundInput(pilot(flight), tuning), TUNING.step);
    const { outcome, seconds, charge } = flight;
    return outcome === 'arrived' ? [{ name, seconds, charge }] : [];
  });
}

/** The whole run of somebody who flew only its first system: the crossing after it goes by the charge they left with. */
export function resultsOf(
  { drive }: starRun.StarRun,
  lightYears: number,
  { seconds, charge }: GateTime,
): starRun.SectionResult[] {
  const { aboard, behindLight, topLevel } = crossing.planCrossing(lightYears, charge, drive);
  return [
    { type: 'system', seconds, galaxy: { years: 0, seconds }, charge },
    {
      ...{ type: 'crossing', seconds: aboard, charge, topLevel },
      galaxy: { years: lightYears, seconds: behindLight },
    },
  ];
}

/** Everybody on the two boards of a crossing: the pilot, the crew, and the pilot's own last run. */
export function racersOf(
  run: starRun.StarRun,
  lightYears: number,
  crew: readonly GateTime[],
  before: readonly starRun.SectionResult[] | null,
): Racer[] {
  const racer = ({ name, seconds, charge }: GateTime, isYou = false): Racer => ({
    ...{ name, isYou, gate: seconds },
    arrival: seconds + crossing.secondsAboard(lightYears, charge, run.drive),
  });
  const you = run.results[0]!;
  const last = before?.[0];
  return [
    racer({ name: 'You', ...you }, true),
    ...crew.map((one) => racer(one)),
    ...(last ? [racer({ name: 'Last time', ...last })] : []),
  ];
}
