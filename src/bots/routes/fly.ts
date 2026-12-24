import { acos, atan2, clamp, PI } from '@/core/dmath';
import { flight, momentum } from '@/sim';
import { cross, dot, length, minus, plus, times, unit, type Vec } from './maths';
import { above, ENTRY_W, fromStar, type Mark, type Place, type Star, shifted } from './track';

/** How a flight went past its star. */
export interface Shape {
  /** The name of the star that it turns round, or of the nearest if it turns round none, and whether the flight also went close past another, before it or after. */
  star: string;
  other: 'none' | 'before' | 'after';
  /** It went through the middle of the gap between two stars and near neither. `star` is the larger of them. */
  isGap: boolean;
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
  /** The same of every star, where there are several, in the order of the place. */
  past: Past[];
}

/** How a flight went past one of several stars. */
export interface Past extends Pick<Shape, 'side' | 'height' | 'bright'> {
  name: string;
  /** Degrees by which its direction changed near there, in all. A wiggle and back is nothing. */
  turn: number;
}

/** A flight that turns less than this near a star only passes it, degrees. */
export const ROUND = 30;

export interface Flown {
  arrived: boolean;
  seconds: number;
  /** At the gate. */
  charge: number;
  /** When it had light enough to open the gate, s, or the end of the flight if it never had. */
  opened: number;
  /** Nearest to the surface of the star that the gate asks for, cu. */
  depth: number;
  /** The cu that it kept to spare over the height that hands can hold at every star. Less than 0 where it grazed one. */
  spare: number;
  /** How fast it was where it came nearest to the last star on its way, cu/s. */
  passing: number;
  /**
   * Its slowest speed while the light was at least half as strong as the strongest on its way, cu/s. The speed at the
   * nearest point would call a ship fast that dives in at full speed and brakes there to stay.
   */
  inLight: number;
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
  /** No hand holds a line nearer to the surface of a star than this share of its radius. */
  graze: 0.1,
  /** A flight that is not there by then never is, s. */
  most: 100,
  /** Steps from one look at the way past the star to the next, and from one point of the path to the next. */
  look: 6,
  /** The light is strong from this share of the strongest on the way. */
  strong: 0.5,
  trace: 12,
  /** The speed falls when it does so by more than this, cu/s². */
  falls: 5,
  /** So near to the surface of a second star is close, cu. */
  close: 300,
  /** Near enough to a star, from its surface, for a turn to be a turn there, cu. */
  reach: 500,
  /** The middle of a gap is this share of it. */
  gap: 0.5,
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
  let opened: number | null = null;
  const passes = place.stars.map((star) => passOf(star, s));
  const gaps = gapsOf(place);
  let was = length([s.vx, s.vy, s.vz]);
  const light: Light[] = [];
  let { charge } = s;
  for (let i = 0; s.outcome === null && s.seconds < most; i++) {
    if (i % TUNING.trace === 0) path.push({ x: s.x, y: s.y, z: s.z });
    momentum.stepFlight(s, pilot(s), dt);
    if (s.charge >= 1) opened ??= s.seconds;
    const speed = length([s.vx, s.vy, s.vz]);
    top = Math.max(top, speed);
    if (was - speed > TUNING.falls * dt) slowing += dt;
    const against = s.push[0] * s.vx + s.push[1] * s.vy + s.push[2] * s.vz;
    if (s.stall > 0 || s.reverse > 0 || (s.thrusting && against < 0)) braking += dt;
    if (s.reverse > 0) reversed += dt;
    was = speed;
    if (i % TUNING.look !== 0) continue;
    light.push({ gain: s.charge - charge, speed });
    charge = s.charge;
    for (const pass of passes) pass.look(s, speed);
    for (const gap of gaps) gap.look(s, speed);
  }
  path.push({ x: s.x, y: s.y, z: s.z });
  return {
    arrived: s.outcome === 'arrived',
    seconds: s.seconds,
    charge: s.charge,
    opened: opened ?? s.seconds,
    depth: passes[place.charging]!.tell().height,
    spare: Math.min(
      ...passes.map((p, i) => p.tell().height - TUNING.graze * place.stars[i]!.radius),
    ),
    passing: passes[lastPass(passes)]!.tell().speed,
    inLight: slowestIn(light),
    hits: s.hits,
    fuel: s.fuel,
    top,
    shape: shapeOf(place, passes, gaps),
    slowing: slowing / s.seconds,
    braking: braking / s.seconds,
    stalls: s.stalls,
    slings: s.slings,
    reversed,
    path,
  };
}

/** What a ship took in between two looks, and how fast it was. */
interface Light {
  gain: number;
  speed: number;
}

/** The slowest speed in the strong light, or 0 for a ship that took in none. */
function slowestIn(light: readonly Light[]): number {
  const strongest = light.reduce((most, { gain }) => Math.max(most, gain), 0);
  if (strongest === 0) return 0;
  const strong = light.filter(({ gain }) => gain >= strongest * TUNING.strong);
  return Math.min(...strong.map(({ speed }) => speed));
}

/** Keeps an eye on how a ship goes past a star. */
export interface Pass {
  look: (s: momentum.Flight, speed: number) => void;
  tell: () => Pick<Shape, 'side' | 'height' | 'speed' | 'swept'>;
  /** When it was nearest, s, and by how many degrees it turned there. */
  when: () => number;
  turn: () => number;
  /** When it last came into the star's bright light, s, or null if it never did. */
  entered: () => number | null;
}

/**
 * Which star a flight's pass is at (FB4, Z18): the last whose bright light it entered, or else the last that it turned
 * round. A brake on the way to a star is braking, however close past another one the ship has come. Where it did neither,
 * it is the star that it came nearest to.
 */
export function lastPass(passes: readonly Pass[]): number {
  const latest = (when: (p: Pass) => number | null): number | undefined =>
    passes
      .flatMap((p, i) => {
        const at = when(p);
        return at === null ? [] : [{ i, at }];
      })
      .sort((a, b) => b.at - a.at)[0]?.i;
  return (
    latest((p) => p.entered()) ??
    latest((p) => (p.turn() >= ROUND ? p.when() : null)) ??
    latest((p) => -p.tell().height)!
  );
}

export function passOf(star: Star, begin: momentum.Flight): Pass {
  let nearest = Number.POSITIVE_INFINITY;
  let speedThere = 0;
  let when = 0;
  let swept = 0;
  let last = unit(fromStar(star, begin));
  let course = unit([begin.vx, begin.vy, begin.vz]);
  let turn: Vec = [0, 0, 0];
  let side: number | null = null;
  let isBefore = dot(fromStar(star, begin), star.on) < 0;
  let entered: number | null = null;
  let isIn = false;
  return {
    look: (s, speed) => {
      const here = fromStar(star, s);
      const far = length(here);
      const height = above(star, s);
      const wasIn = isIn;
      isIn = far <= star.bright;
      if (isIn && !wasIn) entered = s.seconds;
      if (height < nearest) {
        nearest = height;
        speedThere = speed;
        when = s.seconds;
      }
      const heading = unit([s.vx, s.vy, s.vz]);
      if (height <= TUNING.reach) {
        const axis = cross(course, heading);
        const angle = acos(clamp(dot(course, heading), -1, 1));
        if (length(axis) > 0) turn = plus(turn, unit(axis), angle);
      }
      course = heading;
      const now = times(here, 1 / far);
      swept += acos(clamp(dot(now, last), -1, 1));
      last = now;
      const isStill = dot(here, star.on) < 0;
      if (isBefore && !isStill && side === null) side = sideOf(star, here);
      isBefore = isStill;
    },
    tell: () => ({
      side: side ?? 0,
      height: nearest,
      speed: speedThere,
      swept: (swept * 180) / PI,
    }),
    when: () => when,
    turn: () => (length(turn) * 180) / PI,
    entered: () => entered,
  };
}

/** Keeps an eye on how near a ship comes to the middle of the gap between two stars. */
interface Gap {
  look: (s: momentum.Flight, speed: number) => void;
  /** How far from the larger star it went through, and how fast, or null if it did not. `nearest` is to any star. */
  through: (nearest: number) => { star: number; height: number; speed: number } | null;
}

function gapsOf({ stars }: Place): Gap[] {
  return stars.flatMap((_, i) => stars.slice(i + 1).map((_, k) => gapOf(stars, i, i + 1 + k)));
}

function gapOf(stars: readonly Star[], i: number, k: number): Gap {
  const [star, other] = stars[i]!.radius >= stars[k]!.radius ? [i, k] : [k, i];
  const [a, b] = [stars[star]!, stars[other]!];
  let nearest = Number.POSITIVE_INFINITY;
  let [height, speedThere, half] = [0, 0, 0];
  return {
    look: (s, speed) => {
      const here = fromStar(a, s);
      const across = minus(here, fromStar(b, s));
      const far = length(across);
      const wide = (far - a.radius - b.radius) / 2;
      const off = length(minus(here, times(across, (a.radius + wide) / far)));
      if (wide <= 0 || off >= nearest) return;
      [nearest, height, speedThere, half] = [off, length(here) - a.radius, speed, wide];
    },
    through: (least) =>
      nearest <= TUNING.gap * half && least >= TUNING.gap * half
        ? { star, height, speed: speedThere }
        : null,
  };
}

/**
 * The pass that says the most is the nearest one of those with a turn, or the nearest of all where it turns round no star,
 * unless it went through a gap and near neither.
 */
function shapeOf(
  { stars, hasMirror }: Place,
  passes: readonly Pass[],
  gaps: readonly Gap[],
): Shape {
  const all = passes.map((p) => p.tell());
  const past =
    stars.length > 1
      ? stars.map(({ name, bright }, i) => {
          const { side, height } = all[i]!;
          return { name, side, height, bright, turn: passes[i]!.turn() };
        })
      : [];
  const nearest = (from: number[]): number =>
    from.reduce((best, i) => (all[i]!.height < all[best]!.height ? i : best));
  const numbers = all.map((_, i) => i);
  const turned = numbers.filter((i) => passes[i]!.turn() >= ROUND);
  const star = nearest(turned.length > 0 ? turned : numbers);
  const close = all.findIndex((p, i) => i !== star && p.height < TUNING.close);
  const isBefore = close >= 0 && passes[close]!.when() < passes[star]!.when();
  const other = close < 0 ? 'none' : isBefore ? 'before' : 'after';
  for (const gap of gaps) {
    const through = gap.through(all[nearest(numbers)]!.height);
    if (!through) continue;
    const { name, bright } = stars[through.star]!;
    const { swept } = all[through.star]!;
    const { height, speed } = through;
    return {
      star: name,
      bright,
      other,
      isGap: true,
      hasMirror,
      side: 0,
      height,
      speed,
      swept,
      past,
    };
  }
  const { name, bright } = stars[star]!;
  return { star: name, bright, other, isGap: false, hasMirror, ...all[star]!, past };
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
