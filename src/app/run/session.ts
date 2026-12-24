import { fetchedMap, fetchMap, mapOf } from '@/pieces';
import { crossing, ghosts, momentum, starRun } from '@/sim';
import { arrivalOf } from '../crossing/next-star';
import { copyState } from '../proto/copy';

const LIGHTHOUSE = mapOf('lighthouse')!;

/** The first run: the Lighthouse, one crossing, and the arrival. Its version goes up with that of its map. */
export const FIRST_RUN: starRun.RunPlan = {
  id: 'first-run',
  version: 1,
  sections: [
    { type: 'system', map: LIGHTHOUSE.id, version: LIGHTHOUSE.version },
    { type: 'crossing', lightYears: 4.2, to: 'The next star' },
  ],
};

const PAIR = mapOf('pair')!;

/** Two systems and two crossings, because a race ends with an arrival and never at a gate. */
export const RACE: starRun.RunPlan = {
  id: 'two-stars',
  version: 1,
  sections: [
    { type: 'system', map: LIGHTHOUSE.id, version: LIGHTHOUSE.version },
    { type: 'crossing', lightYears: 4.2, to: PAIR.name },
    { type: 'system', map: PAIR.id, version: PAIR.version },
    { type: 'crossing', lightYears: 4.2, to: 'The finish star' },
  ],
};

const isSystem = (s: starRun.Section): s is starRun.SystemSection => s.type === 'system';

/** Every map that a run flies through has to be here before the run begins, since the next one starts at once. */
export async function fetchSystems({ sections }: starRun.RunPlan): Promise<void> {
  await Promise.all(sections.filter(isSystem).map(({ map }) => fetchMap(map)));
}

/** A run names a map without a seed, so it is flown with the first. */
export function buildSystem({ map, version }: starRun.SystemSection): momentum.FlightLeg {
  const file = fetchedMap(map);
  const piece = mapOf(map);
  if (!file || piece?.version !== version)
    throw new Error(`No such system: ${map}, version ${version}`);
  return file.build(piece.seeds?.[0] ?? 1, {});
}

/** A ship at the start of a system: where its crossing has set it down, or at the start of the map. */
export function setDown(
  leg: momentum.FlightLeg,
  tuning: momentum.FlightTuning,
  mark?: Readonly<crossing.Mark>,
): momentum.Flight {
  const flight = momentum.createFlight(leg, RAPIDITY, tuning);
  const shell = arrivalOf(leg);
  if (!mark || !shell) return flight;
  const [nose, up] = [[...shell.course], [...shell.up]] as [momentum.Dir, momentum.Dir];
  const right = [...crossing.rightOf(shell)] as momentum.Dir;
  return Object.assign(flight, crossing.arrivalAt(shell, mark), { nose, up, right });
}

/** The hands on a ship that has just come out of a crossing: nobody flies it until its nose points ahead. */
export const afterTurn =
  (hands: momentum.Pilot): momentum.Pilot =>
  (flight) =>
    flight.seconds < TUNING.turnIn ? momentum.idle() : hands(flight);

/** In a system the sky is at rest: nothing there moves near the speed of light. */
export const RAPIDITY = 0;
const TUNING = {
  step: 1 / 120,
  /** A ship comes out of a crossing tail first. The hands get it when it has come round, s. The picture's `TURN`. */
  turnIn: 0.9,
  startFuel: 100,
  /** Systems where no side is quicker than the computer's own place. A pick with one right answer is no choice. */
  noPick: ['pair'],
};

/**
 * The ship as everybody flies it, the crew too: it has no keel, and it comes into a system without boosts. Rapidity is
 * the crossing's alone, so neither starlight nor a hit changes it.
 */
export const runTuning = (): momentum.FlightTuning => ({
  ...momentum.FLIGHT_TUNING,
  startFuel: TUNING.startFuel,
  startCharges: 0,
  keelBite: 0,
  gateW: 0,
  hitW: 0,
  skimW: 0,
  ringChain: false,
});

/** One pilot's run, stepped by the clock of the page. It knows no picture. */
export class RunSession {
  run: starRun.StarRun;
  flight!: momentum.Flight;
  /** One step before `flight`, to draw between the two. */
  prev!: momentum.Flight;
  /** What happened since the page last emptied it. */
  readonly events: momentum.FlightEvent[] = [];
  /** The results of the last run flown to its end with no part flown again, to compare the next one with. */
  before: readonly starRun.SectionResult[] | null = null;
  /** The ship has come out of a crossing. In a system that is begun again it starts with its nose ahead. */
  private hasCrossed = false;
  /** Time that is not flown yet, s. Less than a step. */
  private carry = 0;
  private readonly legs = new Map<starRun.SystemSection, momentum.FlightLeg>();

  constructor(
    readonly plan: starRun.RunPlan,
    readonly tuning: momentum.FlightTuning,
  ) {
    this.run = starRun.createRun(plan);
    this.enter();
  }

  /** The whole run from its start, and no longer practice. */
  restart(): void {
    if (starRun.isOver(this.run) && !this.run.isPractice) this.before = this.run.results;
    this.run = starRun.createRun(this.plan);
    this.enter();
  }

  restartSection(): void {
    starRun.restartSection(this.run);
    this.enter();
    this.hasCrossed = false;
  }

  /** Share of a step between `prev` and `flight`. */
  get alpha(): number {
    return this.carry / TUNING.step;
  }

  /** How the crossing is shown: burn and brake second for second, and the coast in two. */
  get showing(): crossing.Showing {
    const { crossing: c } = this.run;
    if (!c) throw new Error('There is no crossing');
    return crossing.showingOf(c);
  }
  /** The player's time since the gate, s. Less than the ship's once the coast has begun. */
  get shown(): number {
    return crossing.shownAfter(this.run.crossing!, this.showing, this.run.crossed);
  }

  /** The hands in the approach: the stick, right and up, -1 to 1, and the way back to the computer's own mark. */
  steer(hands: Readonly<{ x: number; y: number; back: boolean }>): void {
    const { approach, moment } = this.run;
    if (approach && !this.run.system) crossing.pickSide(approach, moment, hands);
  }

  private cross(dt: number): void {
    const { run } = this;
    if (!run.crossing || starRun.isOver(run)) return;
    const shell = !run.approach && this.shellAhead();
    if (shell) starRun.approach(run, shell);
    const next = crossing.aboardAfter(run.crossing, this.showing, this.shown + dt);
    starRun.stepRun(run, next - run.crossed);
  }

  /** Flies `dt` seconds of the player's time. A step that ends a section hands the time left over to the next one. */
  advance(dt: number, hands: (flight: momentum.Flight) => momentum.FlightInput): void {
    this.carry += dt;
    const flown = this.hasCrossed ? afterTurn(hands) : hands;
    while (this.run.system && this.carry >= TUNING.step) {
      this.carry -= TUNING.step;
      copyState(this.prev, this.flight);
      const input = ghosts.roundInput(flown(this.flight), this.tuning);
      momentum.stepFlight(this.flight, input, TUNING.step);
      this.events.push(...this.flight.events);
      starRun.stepRun(this.run, 0);
    }
    if (this.run.system) return;
    this.cross(this.carry);
    this.carry = 0;
    this.enter();
  }

  /** The map of a system of this run, built once: the picture knows it by this very object. */
  legOf(section: starRun.SystemSection): momentum.FlightLeg {
    const leg = this.legs.get(section) ?? buildSystem(section);
    this.legs.set(section, leg);
    return leg;
  }

  private shellAhead(): crossing.ArrivalShell | null {
    const next = starRun.awaitedSystem(this.run);
    const shell = next && arrivalOf(this.legOf(next));
    return shell && TUNING.noPick.includes(next.map) ? { ...shell, sides: [] } : shell;
  }

  private enter(): void {
    if (starRun.sectionOf(this.run)?.type !== 'system' || this.run.system) return;
    const next = starRun.awaitedSystem(this.run)!;
    this.hasCrossed = this.run.results.length > 0;
    // On the mark of the crossing before it, again after a restart.
    const mark = this.run.results.at(-1)?.mark;
    this.flight = setDown(this.legOf(next), this.tuning, mark);
    this.prev = setDown(this.flight.leg, this.tuning, mark);
    copyState(this.prev, this.flight);
    this.events.length = 0;
    this.carry = 0;
    starRun.enterSystem(this.run, this.flight);
  }
}

/** The result as one line, to copy and paste. */
export function runLine(run: starRun.StarRun): string {
  const parts = run.results.map(({ type, seconds, charge, topLevel }) =>
    type === 'system'
      ? `system ${seconds.toFixed(2)} s, left with charge ${charge.toFixed(2)}`
      : `crossing ${seconds.toFixed(2)} s, top level ${topLevel!.toFixed(1)}`,
  );
  const { years, seconds } = starRun.galaxyClock(run);
  return [
    ...parts,
    `ship's clock ${starRun.shipClock(run).toFixed(2)} s`,
    `outside ${years.toLocaleString('en-US')} years and ${seconds.toFixed(2)} s`,
    ...(run.isPractice ? ['practice'] : []),
  ].join(' · ');
}
