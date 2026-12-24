import { acos, atan2, clamp, PI } from '@/core/dmath';
import { flight, momentum } from '@/sim';
import { dot, length, times, unit, type Vec } from './maths';
import { ENTRY_W, fromStar, type Mark, type Place, type Star, shifted } from './track';

/** How a flight went past its star. */
export interface Shape {
  /** The name of the star, and whether the flight also went close past another. */
  star: string;
  isBoth: boolean;
  /** How far from the middle of the star its bright light reaches, cu. */
  bright: number;
  /** Whether its mirror image is as good. */
  hasMirror: boolean;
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
  /** So near to the surface of a second star is close, cu. */
  close: 300,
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
  let [top, slowing, braking, reversed] = [0, 0, 0, 0];
  const passes = place.stars.map((star) => passOf(star, s));
  let was = length([s.vx, s.vy, s.vz]);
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
    for (const pass of passes) pass.look(s, speed);
  }
  path.push({ x: s.x, y: s.y, z: s.z });
  return {
    arrived: s.outcome === 'arrived',
    seconds: s.seconds,
    charge: s.charge,
    hits: s.hits,
    fuel: s.fuel,
    top,
    shape: shapeOf(place, passes),
    slowing: slowing / s.seconds,
    braking: braking / s.seconds,
    stalls: s.stalls,
    slings: s.slings,
    reversed,
    path,
  };
}

/** Keeps an eye on how a ship goes past a star. */
interface Pass {
  look: (s: momentum.Flight, speed: number) => void;
  tell: () => Pick<Shape, 'side' | 'height' | 'speed' | 'swept'>;
}

function passOf(star: Star, begin: momentum.Flight): Pass {
  let nearest = Number.POSITIVE_INFINITY;
  let speedThere = 0;
  let swept = 0;
  let last = unit(fromStar(star, begin));
  let side: number | null = null;
  let isBefore = dot(fromStar(star, begin), star.on) < 0;
  return {
    look: (s, speed) => {
      const here = fromStar(star, s);
      const far = length(here);
      if (far < nearest) {
        nearest = far;
        speedThere = speed;
      }
      const now = times(here, 1 / far);
      swept += acos(clamp(dot(now, last), -1, 1));
      last = now;
      const isStill = dot(here, star.on) < 0;
      if (isBefore && !isStill && side === null) side = sideOf(star, here);
      isBefore = isStill;
    },
    tell: () => ({
      side: side ?? 0,
      height: nearest - star.radius,
      speed: speedThere,
      swept: (swept * 180) / PI,
    }),
  };
}

/** The pass that says the most is the one nearest to the surface of a star. */
function shapeOf({ stars, hasMirror }: Place, passes: readonly Pass[]): Shape {
  const all = passes.map((p) => p.tell());
  const star = all.reduce((best, p, i) => (p.height < all[best]!.height ? i : best), 0);
  const isBoth = all.some((p, i) => i !== star && p.height < TUNING.close);
  const { name, bright } = stars[star]!;
  return { star: name, bright, isBoth, hasMirror, ...all[star]! };
}

const sideOf = ({ inside, up }: Star, here: Vec): number =>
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
