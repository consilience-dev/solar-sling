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

/**
 * Two systems and two crossings, because a race ends with an arrival and never at a gate. It begins on the last seconds
 * of a brake, for which there is no countdown but the brake itself: the clocks start as the ship arrives.
 */
export const RACE: starRun.RunPlan = {
  id: 'two-stars',
  version: 2,
  opening: { lightYears: 4.2, charge: 1, seconds: 3 },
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
    isTurningIn(flight) ? momentum.idle() : hands(flight);
const isTurningIn = ({ seconds }: momentum.Flight): boolean => seconds < TUNING.turnIn;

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
  /** The one in the system, or in the last. In the opening of the first run there is none yet. */
  flight!: momentum.Flight;
  /** One step before `flight`, to draw between the two. */
  prev!: momentum.Flight;
  /** What happened since the page last emptied it. */
  readonly events: momentum.FlightEvent[] = [];
  /** The results of the last run flown to its end with no part flown again, to compare the next one with. */
  before: readonly starRun.SectionResult[] | null = null;
  /** Where the opening of that run arrived. */
  private openedBefore: starRun.Arrival | null = null;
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
    this.begin();
  }

  /** The whole run from its start, and no longer practice. */
  restart(): void {
    if (starRun.isOver(this.run) && !this.run.isPractice) {
      this.before = this.run.results;
      this.openedBefore = this.run.opened;
    }
    this.run = starRun.createRun(this.plan);
    this.begin();
  }

  restartSection(): void {
    starRun.restartSection(this.run);
    this.enter();
    this.hasCrossed = false;
  }

  /** Where that last run came into the system that is ahead now, or null. */
  get arrivalBefore(): starRun.Arrival | null {
    if (starRun.isOpening(this.run)) return this.openedBefore;
    const { mark, markAt } = this.before?.[this.run.results.length] ?? {};
    return mark && markAt !== undefined ? { mark, markAt } : null;
  }

  /** The pilot flies the ship: it is in a system, and has come round after its arrival. */
  get isInHand(): boolean {
    return this.run.system !== null && !(this.hasCrossed && isTurningIn(this.flight));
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

  private begin(): void {
    this.carry = 0;
    if (starRun.isOpening(this.run)) this.lookAhead();
    else this.enter();
  }

  private lookAhead(): void {
    const shell = !this.run.approach && this.shellAhead();
    if (shell) starRun.approach(this.run, shell);
  }

  private cross(dt: number): void {
    const { run } = this;
    if (!run.crossing || starRun.isOver(run)) return;
    this.lookAhead();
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
    const { run } = this;
    if (starRun.sectionOf(run)?.type !== 'system' || run.system || starRun.isOpening(run)) return;
    const next = starRun.awaitedSystem(this.run)!;
    const { opened, results } = run;
    this.hasCrossed = results.length > 0 || run.plan.opening !== undefined;
    // On the mark of the crossing before it, again after a restart.
    const { mark } = results.at(-1) ?? opened ?? {};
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
