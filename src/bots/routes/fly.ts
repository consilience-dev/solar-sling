import { acos, atan2, clamp, PI } from '@/core/dmath';
import { flight, momentum } from '@/sim';
import { dot, length, times, unit, type Vec } from './maths';
import { ENTRY_W, fromStar, type Mark, type Place, shifted } from './track';

/** How a flight went past its star. */
export interface Shape {
  /** Degrees round the line from start to gate: 0 on the inside of the bend, 90 over the star, 180 behind it. */
  side: number;
  /** Nearest to the star's surface, cu, and the speed there, cu/s. */
  height: number;
  speed: number;
  /** Degrees that it went round the star in all, from the start to the gate. */
  swept: number;
}

export interface Flown {
  arrived: boolean;
  seconds: number;
  /** At the gate. */
  charge: number;
  hits: number;
  fuel: number;
  top: number;
  shape: Shape;
  /** Share of the time in which the speed falls, and in which the pilot makes it fall. */
  slowing: number;
  braking: number;
  stalls: number;
  slings: number;
  reversed: number;
  /** Where it was, a few times a second. */
  path: { x: number; y: number; z: number }[];
}

const TUNING = {
  /** A flight that is not there by then never is, s. */
  most: 100,
  /** Steps from one look at the way past the star to the next, and from one point of the path to the next. */
  look: 6,
  trace: 12,
  /** The speed falls when it does so by more than this, cu/s². */
  falls: 5,
};
export const LONGEST = TUNING.most;

/** A ship that has just arrived. */
export function startAt(place: Place, mark: Mark | null): momentum.Flight {
  const s = momentum.createFlight(place.track, ENTRY_W, { ...place.ship });
  const [x, y, z] = shifted(place, mark);
  s.x += x;
  s.y += y;
  s.z += z;
  return s;
}

/** One flight from so many cu beside the start, or beside the mark that the pilot set. */
export function fly(
  place: Place,
  pilot: momentum.Pilot,
  {
    aside = [0, 0],
    most = TUNING.most,
    mark = null,
  }: { aside?: readonly [number, number]; most?: number; mark?: Mark | null } = {},
): Flown {
  const s = startAt(place, mark);
  s.x += aside[0];
  s.y += aside[1];
  const dt = flight.STEP_SECONDS;
  const path: Flown['path'] = [];
  let [top, slowing, braking, reversed, swept] = [0, 0, 0, 0, 0];
  let nearest = Number.POSITIVE_INFINITY;
  let speedThere = 0;
  let last = unit(fromStar(place, s));
  let was = length([s.vx, s.vy, s.vz]);
  let side: number | null = null;
  let isBefore = dot(fromStar(place, s), place.on) < 0;
  for (let i = 0; s.outcome === null && s.seconds < most; i++) {
    if (i % TUNING.trace === 0) path.push({ x: s.x, y: s.y, z: s.z });
    momentum.stepFlight(s, pilot(s), dt);
    const speed = length([s.vx, s.vy, s.vz]);
    top = Math.max(top, speed);
    if (was - speed > TUNING.falls * dt) slowing += dt;
    const against = s.push[0] * s.vx + s.push[1] * s.vy + s.push[2] * s.vz;
    if (s.stall > 0 || s.reverse > 0 || (s.thrusting && against < 0)) braking += dt;
    if (s.reverse > 0) reversed += dt;
    was = speed;
    if (i % TUNING.look !== 0) continue;
    const here = fromStar(place, s);
    const far = length(here);
    if (far < nearest) {
      nearest = far;
      speedThere = speed;
    }
    const now = times(here, 1 / far);
    swept += acos(clamp(dot(now, last), -1, 1));
    last = now;
    const isStill = dot(here, place.on) < 0;
    if (isBefore && !isStill && side === null) side = sideOf(place, here);
    isBefore = isStill;
  }
  path.push({ x: s.x, y: s.y, z: s.z });
  return {
    arrived: s.outcome === 'arrived',
    seconds: s.seconds,
    charge: s.charge,
    hits: s.hits,
    fuel: s.fuel,
    top,
    shape: {
      side: side ?? 0,
      height: nearest - place.star.radius,
      speed: speedThere,
      swept: (swept * 180) / PI,
    },
    slowing: slowing / s.seconds,
    braking: braking / s.seconds,
    stalls: s.stalls,
    slings: s.slings,
    reversed,
    path,
  };
}

const sideOf = ({ inside, up }: Place, here: Vec): number =>
  (atan2(dot(here, up), dot(here, inside)) * 180) / PI;

/** From up to 40 cu beside the start, each with a pilot who aims off to another side. */
const ASIDE = [-40, -20, 0, 20, 40];
export const STARTS: readonly { aside: readonly [number, number]; turn: number }[] = ASIDE.flatMap(
  (x, i) =>
    ASIDE.map((y, j) => ({
      aside: [x, y] as const,
      turn: ((i * ASIDE.length + j) * 0.618034) % 1,
    })),
);
/** The middle and four of the corners, for a search. */
export const FEW_STARTS = [12, 0, 4, 20, 24].map((i) => STARTS[i]!);

export const nameOfSide = (side: number): 'in front' | 'over' | 'behind' | 'under' => {
  if (Math.abs(side) <= 45) return 'in front';
  if (Math.abs(side) >= 135) return 'behind';
  return side > 0 ? 'over' : 'under';
};
