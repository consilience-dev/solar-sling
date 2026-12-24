import { fetchedMap, fetchMap, mapOf } from '@/pieces';
import { crossing, ghosts, momentum, starRun } from '@/sim';
import { NEXT_SHELL } from '../crossing/next-star';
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

/** In a system the sky is at rest: nothing there moves near the speed of light. */
export const RAPIDITY = 0;
const TUNING = {
  step: 1 / 120,
  startFuel: 100,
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
  /** Time that is not flown yet, s. Less than a step. */
  private carry = 0;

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
    if (!run.approach) starRun.approach(run, NEXT_SHELL);
    const next = crossing.aboardAfter(run.crossing, this.showing, this.shown + dt);
    starRun.stepRun(run, next - run.crossed);
  }

  /** Flies `dt` seconds of the player's time. A step that ends a section hands the time left over to the next one. */
  advance(dt: number, hands: (flight: momentum.Flight) => momentum.FlightInput): void {
    this.carry += dt;
    while (this.run.system && this.carry >= TUNING.step) {
      this.carry -= TUNING.step;
      copyState(this.prev, this.flight);
      const input = ghosts.roundInput(hands(this.flight), this.tuning);
      momentum.stepFlight(this.flight, input, TUNING.step);
      this.events.push(...this.flight.events);
      starRun.stepRun(this.run, 0);
    }
    if (this.run.system) return;
    this.cross(this.carry);
    this.carry = 0;
    this.enter();
  }

  private enter(): void {
    if (starRun.sectionOf(this.run)?.type !== 'system' || this.run.system) return;
    const next = starRun.awaitedSystem(this.run)!;
    this.flight = momentum.createFlight(buildSystem(next), RAPIDITY, this.tuning);
    this.prev = momentum.createFlight(this.flight.leg, RAPIDITY, this.tuning);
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
