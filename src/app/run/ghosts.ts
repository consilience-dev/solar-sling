import { GHOST_COLORS, type GhostShip } from '@/render/momentum/ghosts';
import { ghosts, type momentum, type starRun } from '@/sim';
import type { CrewRun } from './rivals';

const TUNING = {
  /** Whom a new player meets. */
  first: 'pilot',
  /** Seconds that a ghost stays at the gate after it has arrived. */
  linger: 1.5,
  /** Less than this is level, s. */
  level: 0.05,
};

const STEP = 1 / 120;

/** On the ship's clock, which a race goes by. */
export const totalOf = (results: readonly starRun.SectionResult[]): number =>
  results.reduce((sum, { seconds }) => sum + seconds, 0);

/**
 * Whom to race: the one just ahead of the pilot's best, s on the ship's clock over the whole race. Before there is a
 * best it is the Pilot, and whoever beats them all races the quickest.
 */
export function rivalFor(crew: readonly CrewRun[], best: number | null): CrewRun | null {
  const slowestFirst = [...crew].sort((a, b) => totalOf(b.results) - totalOf(a.results));
  if (best === null)
    return crew.find(({ rung }) => rung === TUNING.first) ?? slowestFirst.at(-1) ?? null;
  return slowestFirst.find((one) => totalOf(one.results) < best) ?? slowestFirst.at(-1) ?? null;
}

/**
 * How the rival stands in the whole race as both come into a system, `mine` being the pilot's clock there. A ghost starts
 * every system level with the pilot, so without this it would seem to be level in the race.
 */
export function standing(
  rival: CrewRun,
  crew: readonly CrewRun[],
  flown: number,
  mine: number,
): string {
  const { name } = rival;
  if (flown === 0) return `The ${name} flies with you.`;
  /** s that the pilot is ahead of one of them. */
  const lead = ({ results }: CrewRun) => totalOf(results.slice(0, flown)) - mine;
  const ahead = lead(rival);
  const least = Math.min(ahead, ...crew.map(lead));
  if (least >= TUNING.level) return `You lead the race by ${least.toFixed(1)} s.`;
  if (Math.abs(ahead) < TUNING.level) return `The ${name} is level with you in the race.`;
  const where = ahead < 0 ? 'ahead' : 'behind';
  return `The ${name} is ${Math.abs(ahead).toFixed(1)} s ${where} in the race.`;
}

interface Flyer {
  run: ghosts.GhostRun;
  pose: ghosts.GhostPose;
  ship: GhostShip;
}

/** The crew's ships in the system that the pilot flies. Each flies its own line from the start of the map. */
export class RaceGhosts {
  private flyers: Flyer[] = [];
  private seconds = 0;
  private charge = 0;
  private marks = 0;

  /** `crew` fly along through the system that is section `at` of the run, from this moment of its clock. */
  enter(crew: readonly CrewRun[], at: number, seconds = 0): void {
    this.seconds = seconds;
    this.charge = this.marks = 0;
    this.flyers = crew.slice(0, ghosts.MOST_GHOSTS).flatMap(({ name, rung, flights }) => {
      const run = flights.get(at);
      if (!run) return [];
      const pose = ghosts.newPose();
      return [{ run, pose, ship: { pose, events: [], color: GHOST_COLORS[rung], label: name } }];
    });
  }

  /**
   * The other ships at a moment of the system's clock, with the part of a step that is drawn. `turning`: s until the
   * clock starts. They come in as the pilot does.
   */
  ships(seconds: number, { charge }: Pick<momentum.Flight, 'charge'>, turning = 0): GhostShip[] {
    const from = this.seconds;
    this.seconds = seconds;
    this.marks += ghosts.marksBetween(this.charge, charge).length;
    this.charge = charge;
    return this.flyers.flatMap(({ run, pose, ship }) => {
      if (seconds > ghosts.secondsOf(run) + TUNING.linger) return [];
      ghosts.poseAt(run, seconds, pose);
      pose.x -= pose.vx * turning;
      pose.y -= pose.vy * turning;
      pose.z -= pose.vz * turning;
      ship.events = ghosts.eventsBetween(run, from, seconds);
      ship.isAhead = marksOf(run, seconds) > this.marks;
      return [ship];
    });
  }
}

/** How many marks the charge of a run has passed by a moment. */
const marksOf = ({ events }: ghosts.GhostRun, seconds: number): number =>
  events.filter(({ name, step }) => name === 'charge' && step * STEP <= seconds).length;
