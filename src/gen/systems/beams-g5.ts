/** Timing for the two beams of a neutron star: where they have to start to miss a given flight. */
import type { HazardSpec, SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, hypot, PI, sinh } from '@/core';
import { entryRapidities } from './checks';
import { TABLES } from './kit';
import type { GenParams } from './types';

const TUNING = {
  /** Rotation angles tried over half a turn. */
  phases: 36,
  /** Extra width given to the beams, rad: covers what happens between two looks. */
  margin: 0.02,
  /** Time step of a coasting ship, s. */
  step: 0.05,
  /** Worth of an unharmed idle ship at par and, step by step, at entry speeds further from it. */
  idleWorth: [6, 2, 1],
};

export type Beam = Extract<HazardSpec, { kind: 'beam' }>;
type Shell = Extract<HazardSpec, { kind: 'shell' }>;

export const PHASES = TUNING.phases;

/** The rotation angles tried for the beams, over half a turn. */
export const phaseAt = (i: number): number => (PI * i) / TUNING.phases;

export const beamOf = (hazards: readonly HazardSpec[]): Beam | undefined =>
  hazards.find((h): h is Beam => h.kind === 'beam');

/** Watches a flight and keeps, for every rotation angle, whether the beams have missed the ship so far. */
export class Track {
  readonly clear = new Array<boolean>(TUNING.phases).fill(true);

  constructor(private readonly beam: Beam) {}

  add(x: number, y: number, t: number): void {
    const { beam } = this;
    const r = hypot(x, y);
    if (r > beam.length + SHIP_RADIUS_SU || r < beam.innerRadius) return;
    const reach = beam.halfWidth + SHIP_RADIUS_SU / r + TUNING.margin;
    const angle = atan2(y, x) - beam.angVel * t;
    // Rotation angles that would put a beam here. They repeat every half turn, because there are two beams.
    const { phases } = TUNING;
    const last = Math.floor(((angle + reach) * phases) / PI);
    for (let i = Math.ceil(((angle - reach) * phases) / PI); i <= last; i++) {
      this.clear[((i % phases) + phases) % phases] = false;
    }
  }
}

/**
 * The path of a ship that enters at `x` and does nothing. Shells shove it, everything else is left out.
 * Ends at the rim or when `look` returns true.
 */
export function coastPath(
  stage: Pick<SystemSpec, 'radius' | 'hazards'>,
  x: number,
  w: number,
  look: (x: number, y: number, t: number) => boolean,
): void {
  const { radius } = stage;
  const dt = TUNING.step;
  const waiting = new Set(stage.hazards.filter((h): h is Shell => h.kind === 'shell'));
  const ship = { x, y: TABLES.stage.entryInset - Math.sqrt(radius * radius - x * x) };
  const p = { x: 0, y: sinh(w) };
  for (let t = 0; hypot(ship.x, ship.y) < radius; t += dt) {
    const r = hypot(ship.x, ship.y);
    for (const shell of waiting) {
      const front = shell.speed * (t - shell.t0);
      if (front <= 0 || front >= shell.maxRadius || r === 0) continue;
      if (Math.abs(r - front) > shell.thickness / 2) continue;
      waiting.delete(shell);
      p.x += (shell.kick * ship.x) / r;
      p.y += (shell.kick * ship.y) / r;
    }
    if (look(ship.x, ship.y, t)) return;
    const slow = C_SU / Math.sqrt(1 + p.x * p.x + p.y * p.y);
    ship.x += p.x * slow * dt;
    ship.y += p.y * slow * dt;
  }
}

/**
 * How well every rotation angle treats a ship that crosses the centre lane without doing anything, at par
 * and at entry speeds around it.
 */
export function idleScores(
  p: GenParams,
  stage: Pick<SystemSpec, 'radius' | 'hazards'>,
  x: number,
): number[] {
  const beam = beamOf(stage.hazards)!;
  const scores = new Array<number>(TUNING.phases).fill(0);
  const speeds = entryRapidities(p);
  const par = (speeds.length - 1) / 2;
  speeds.forEach((w, k) => {
    const worth = TUNING.idleWorth[Math.abs(k - par)];
    if (!worth) return;
    const track = new Track(beam);
    coastPath(stage, x, w, (sx, sy, t) => {
      track.add(sx, sy, t);
      return false;
    });
    track.clear.forEach((clear, i) => {
      if (clear) scores[i]! += worth;
    });
  });
  return scores;
}
