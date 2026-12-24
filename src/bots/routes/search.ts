import { acos, clamp, cos, exp, PI, sin, TAU } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import { CROSSINGS, crossingSeconds, FULL_CHARGE } from './clocks';
import { FEW_STARTS, type Flown, fly, LONGEST, type Past, type Shape, STARTS } from './fly';
import {
  beside,
  cross,
  dot,
  length,
  mean,
  minus,
  plus,
  swung,
  times,
  unit,
  type Vec,
} from './maths';
import { FLAT_OUT, PERFECT, type Plan, routePilot, type SecondTurn, type Skill } from './pilot';
import { lightOn, type Mark, onRing, type Place, SHIP, type Star } from './track';

/** The two clocks: `finish` counts the flying, `ship` the flying and the crossing after it. */
export type Clock = 'finish' | 'ship';
export const CLOCKS: readonly Clock[] = ['finish', 'ship'];

/** Acts a quarter of a second late and aims a few degrees off. */
export const STEADY: Readonly<Skill> = { delay: 0.25, aim: 3, share: 1 };

/** How much is tried. Counted in flights, so that a report does not depend on the machine. */
export interface Effort {
  /** Another one rolls the dice of the small changes anew, and shows how sure a close call is. */
  seed: number;
  /** Of the coarse grid and of the obvious ways it flies one plan in so many. */
  sparse: number;
  /** Plans of each clock that are made better, and by how many tries each. */
  climbs: number;
  /** Routes of the coarse grid that are also flown with the sling and the dodge at either end of the arc. */
  helped: number;
  tries: number;
  /** The same once more for the best routes. */
  finals: number;
  finalTries: number;
  /** So many of the best on each clock climb so many times more, with other dice. */
  leaders: number;
  rounds: number;
  /** For the pilots who are not perfect, who fly every plan several times. */
  steadyClimbs: number;
  steadyTries: number;
  /** Plans of each pilot and clock that every ghost flies with each charge. */
  ghostPlans: number;
}

export const FULL: Readonly<Effort> = {
  seed: 20261224,
  sparse: 1,
  climbs: 32,
  helped: 120,
  tries: 120,
  finals: 12,
  finalTries: 600,
  leaders: 4,
  rounds: 4,
  steadyClimbs: 12,
  steadyTries: 120,
  ghostPlans: 5,
};

/** A quick look for somebody who tunes a map. It misses more. */
export const QUICK: Readonly<Effort> = {
  seed: FULL.seed,
  sparse: 5,
  climbs: 12,
  helped: 60,
  tries: 60,
  finals: 5,
  finalTries: 150,
  leaders: 2,
  rounds: 2,
  steadyClimbs: 5,
  steadyTries: 40,
  ghostPlans: 5,
};

const TUNING = {
  /** The coarse grid: sides, heights, how early the arc begins (degrees), and speeds. */
  sides: 8,
  heights: [60, 150, 280],
  early: [0, 45],
  speedsIn: [420, FLAT_OUT],
  speedsRound: [170, 280, 420, 560],
  speedOut: FLAT_OUT,
  charges: [1, 2, 4, 8],
  boosts: [
    [0, 0, 0],
    [3, 0, 0],
  ] as Vec[],
  leastArc: 12,
  /**
   * Roads that turn round one star and then round another: heights and speeds, each round either. They leave with what
   * two stars gave them: one that waits for more goes round again, and is no start for a quick road.
   */
  double: { heights: [100, 300], speeds: [300, 560] },
  /** For every plan that turns once and goes on to the next round, so many go on that turn twice. */
  doubles: 1,
  /** How often a change to a road that turns twice is one to its second turn. */
  atSecond: 0.45,
  /** The obvious way: how high over the star, how far round it the ship arrives, degrees, and how fast it comes. */
  obvious: {
    heights: [60, 120, 180, 240],
    turns: [30, 45, 60, 75, 90],
    speeds: [160, 230, 300, 450, FLAT_OUT],
    boosts: [
      [0, 0, 0],
      [2, 0, 1],
      [0, 0, 3],
      [3, 0, 0],
    ] as Vec[],
  },
  /**
   * Two flights are one route when they pass the star on the same side at nearly the same height and speed, and go round it
   * nearly as far: degrees, cu or a share of the height, a share of the speed, degrees.
   */
  same: { side: 40, height: 60, heightShare: 0.4, speed: 0.25, swept: 100 },
  /** Two ways on one side of a star are two roads when their heights differ by more than this share of its bright light's reach. */
  road: 0.5,
  /** So many times as high as a star's bright light reaches, a road has nothing to do with that star. */
  wide: 2,
  /** The first and the last changes that a climb tries, cu, and the share of a speed or a charge that goes with 100 cu. */
  stride: [130, 12],
  share: 0.25,
  slowest: 60,
  fastest: FLAT_OUT,
  mostCharge: FULL_CHARGE,
  /** A stride is shorter by up to e to this. */
  finer: 3,
  twice: 0.5,
  /** How often a climb moves the mark where the ship arrives, and the cu of a stride that move it by a whole radius. */
  marks: 0.15,
  markStride: 260,
  /** The coarse grid also arrives so far out on the side of the star that it is bound for, in shares of the radius. */
  markOut: 0.7,
  /** What a second too many on the ship's clock counts for in a climb that has a limit there. */
  outside: 4,
  /** What a cu too near to the star counts for in a climb that has to stay out, s. */
  tooDeep: 0.05,
  /** What a cu/s too slow in the strong light counts for in a climb that has to be fast there, s. */
  tooSlow: 0.02,
  /** Plans in a job, and how fast a flight of the coarse grid has to be on the straight lines past the star, cu/s. */
  batch: 16,
  coarse: 180,
  /** It also has the time to charge so many times over at this height over the star, cu. */
  charging: { times: 2, height: 100 },
  /** The clock of a flight that does not arrive, s, however near it came. */
  lost: 2 * LONGEST,
};

/** A little late, and then a little wide to three sides: what a good pilot does on a bad day. */
export const LOOSE: readonly Skill[] = [
  { delay: 0.1, aim: 0, share: 1 },
  { delay: 0, aim: 1.5, turn: 0, share: 1 },
  { delay: 0, aim: 1.5, turn: 1 / 3, share: 1 },
  { delay: 0, aim: 1.5, turn: 2 / 3, share: 1 },
];

/** Who flies. */
export type Who = 'perfect' | 'loose' | 'steady';

/** A plan and what came of it. */
export interface Tried {
  plan: Plan;
  /** One flight of a perfect pilot, or one from each start of a steady one. */
  flights: Flown[];
  shape: Shape;
}

/** Seconds on a clock. The crossing is the shortest one: a longer one adds the same to every flight. */
export function secondsOn(clock: Clock, f: Flown, lightYears: number = CROSSINGS[0]): number {
  if (!f.arrived) return TUNING.lost;
  return clock === 'finish' ? f.seconds : f.seconds + crossingSeconds(f.charge, lightYears);
}

export const score = (clock: Clock, { flights }: Tried): number =>
  mean(flights.map((f) => secondsOn(clock, f)));

/** The nearest that its flights came to the surface of the star that the gate asks for, on the average, cu. */
export const depthOf = ({ flights }: Tried): number => mean(flights.map((f) => f.depth));
/** Two ways to say how fast a road goes past the star: at the nearest point of the last star, or at the slowest in the strong light. */
export type Pace = 'passing' | 'inLight';
/** Its flights' pace, on the average, cu/s. */
export const paceOf = (pace: Pace, { flights }: Tried): number => mean(flights.map((f) => f[pace]));
/** The nearest that they came to any star, over the height that hands can hold there. The flight that speaks for the rest may not graze one either. */
export function spareOf({ flights, shape }: Tried): number {
  const middle = flights.find((f) => f.shape === shape);
  return Math.min(mean(flights.map((f) => f.spare)), middle?.spare ?? Number.POSITIVE_INFINITY);
}

export function tryPlan(place: Place, plan: Plan, skill: Skill = PERFECT, most = LONGEST): Tried {
  const flown = fly(place, routePilot(place, plan, skill), { most, mark: plan.mark });
  return { plan, flights: [flown], shape: flown.shape };
}

export function trySkills(place: Place, plan: Plan, skills: readonly Skill[]): Tried {
  const flights = skills.map((skill) =>
    fly(place, routePilot(place, plan, skill), { mark: plan.mark }),
  );
  return { plan, flights, shape: flights[0]!.shape };
}

export function trySteady(place: Place, plan: Plan, starts: typeof STARTS = STARTS): Tried {
  const flights = starts.map(({ aside, turn }) =>
    fly(place, routePilot(place, plan, { ...STEADY, turn }), { aside, mark: plan.mark }),
  );
  // The flight from the middle of the starts speaks for the rest.
  return { plan, flights, shape: flights[starts.findIndex((s) => dotOf(s.aside) === 0)]!.shape };
}
const dotOf = ([x, y]: readonly [number, number]): number => x * x + y * y;

export function isSameRoute(a: Shape, b: Shape): boolean {
  const { speed, swept } = TUNING.same;
  return (
    isSamePlace(a, b) &&
    Math.abs(a.speed - b.speed) <= speed * Math.max(a.speed, b.speed) &&
    Math.abs(a.swept - b.swept) <= swept
  );
}

/** Whether they pass the star on the same side and at the same height, however fast. */
function isSamePlace(a: Shape, b: Shape): boolean {
  const { height, heightShare } = TUNING.same;
  const near = Math.max(height, heightShare * Math.max(a.height, b.height));
  return isSameSide(a, b) && Math.abs(a.height - b.height) <= near;
}

function isSameSide(a: Shape, b: Shape): boolean {
  return a.star === b.star && a.other === b.other && a.isGap === b.isGap && isAlike(a.side, b.side);
}

type Height = Pick<Past, 'height' | 'bright'>;

/** Whether two sides, in degrees, are nearly one. */
function isAlike(a: number, b: number): boolean {
  const turn = Math.abs(a - b) % 360;
  return Math.min(turn, 360 - turn) <= TUNING.same.side;
}

const mirrored = (shape: Shape): Shape =>
  shape.hasMirror ? { ...shape, side: -shape.side } : shape;

/**
 * One road: the same side of the same star, or its mirror image, and not so far over one another that a player sees two.
 * Where there are several stars it has to be so at each of them. Which one was the nearest, and whether another counted as
 * close, can turn on a few cu, so that says nothing here.
 */
export function isSameTrack(a: Shape, b: Shape): boolean {
  if (a.past.length < 2 || b.past.length < 2)
    return isNear(a, b) && (isSameSide(a, b) || isSameSide(mirrored(a), b));
  const isSame = (turn: number): boolean =>
    a.past.every((at, i) => {
      const other = b.past[i]!;
      const isWide = Math.min(at.height, other.height) > TUNING.wide * at.bright;
      return isWide || (isNear(at, other) && isAlike(turn * at.side, other.side));
    });
  return isSame(1) || (a.hasMirror && isSame(-1));
}

const isNear = (a: Height, b: Height): boolean =>
  Math.abs(a.height - b.height) <= TUNING.road * a.bright;

/**
 * The same, or a mirror image: the way over a star and the way under it. The mirror is the plane through the way in, every
 * star and the gate, where there is one.
 */
export const isSameOrMirror = (a: Shape, b: Shape): boolean =>
  isSameRoute(a, b) || isSameRoute(mirrored(a), b);

/** The best of each route, best first. */
export function routesOf(all: readonly Tried[], clock: Clock): Tried[] {
  const ranked = all
    .map((t) => ({ t, seconds: score(clock, t) }))
    .filter(({ seconds }) => seconds < LONGEST)
    .sort((a, b) => a.seconds - b.seconds);
  const routes: Tried[] = [];
  for (const { t } of ranked)
    if (!routes.some((r) => isSameRoute(r.shape, t.shape))) routes.push(t);
  return routes;
}

/** An arc round the star from beside `out` to where the way to the gate, or to another place, just clears it. */
export function arc(
  { radius: surface, gate }: Star,
  out: Vec,
  height: number,
  isLong: boolean,
  to: Vec = gate,
): Pick<Plan, 'first' | 'last' | 'isLong'> {
  const radius = surface + height;
  const goal = unit(to);
  const side = beside(out, goal);
  const between = acos(clamp(dot(out, goal), -1, 1));
  const leaves = acos(Math.min(1, radius / length(to)));
  const least = (TUNING.leastArc * PI) / 180;
  const angle = Math.max(least, (isLong ? TAU - between : between) - leaves);
  const last = swung(out, times(side, isLong ? -1 : 1), angle);
  return { first: times(out, radius), last: times(last, radius), isLong: angle > PI };
}

const PLAIN: Pick<Plan, 'mark' | 'laps' | 'stays' | 'brake' | 'turns' | 'second'> = {
  mark: null,
  laps: 0,
  stays: 'round',
  brake: 'engine',
  turns: ['engine', 'engine'],
  second: null,
};

/** Where to arrive for a pass on this side of the star: at the computer's own place, or out on that side. */
function marksToward({ track: { arrival } }: Place, aside: Vec): (Mark | null)[] {
  if (!arrival) return [null];
  const { course, up, own } = arrival;
  const out = times(aside, TUNING.markOut);
  const marks: Mark[] = [
    [own.right, own.up],
    [dot(out, cross(up, course)), dot(out, up)],
  ];
  return marks.map((mark) => onRing(arrival, mark));
}

/** Every plan of the coarse grid. */
export function* grid(place: Place): Generator<Plan> {
  for (const [i, star] of place.stars.entries()) yield* gridAt(place, star, i);
  for (const i of place.stars.keys())
    for (const k of place.stars.keys()) if (i !== k) yield* gridTwice(place, i, k);
}

/** The sides on which to pass a star, square to the way back to where the ship comes from. */
function sidesOf(back: Vec, star: Star): Vec[] {
  const right = beside(back, star.inside);
  const up = beside(back, star.up);
  return Array.from({ length: TUNING.sides }, (_, i) => {
    const turn = (i * TAU) / TUNING.sides;
    return unit(plus(times(right, cos(turn)), up, sin(turn)));
  });
}

/** Round one star, then round another, then to the gate. */
function* gridTwice(place: Place, star: number, other: number): Generator<Plan> {
  const { heights, speeds } = TUNING.double;
  const [a, b] = [place.stars[star]!, place.stars[other]!];
  const over = minus(b.middle, a.middle);
  const both = [false, true];
  const seconds = sidesOf(unit(times(over, -1)), b).flatMap((out) =>
    heights.flatMap((height) => both.map((isLong) => arc(b, out, height, isLong))),
  );
  for (const aside of sidesOf(unit(a.start), a))
    for (const height of heights)
      for (const isLong of both) {
        const way = arc(a, aside, height, isLong, over);
        const mark = marksToward(place, aside).at(-1)!;
        for (const next of seconds)
          for (const speed of speeds)
            for (const after of speeds)
              yield {
                ...PLAIN,
                ...way,
                star,
                mark,
                speeds: [FLAT_OUT, speed, TUNING.speedOut],
                charge: 0,
                isEarly: true,
                boosts: [0, 0, 0],
                second: { ...next, star: other, speed: after, turns: ['engine', 'engine'] },
              };
      }
}

function* gridAt(place: Place, star: Star, number: number): Generator<Plan> {
  const T = TUNING;
  const back = unit(star.start);
  for (const aside of sidesOf(back, star)) {
    for (const mark of marksToward(place, aside))
      for (const early of T.early)
        for (const height of T.heights)
          for (const isLong of [false, true]) {
            const way = arc(
              star,
              swung(aside, beside(aside, back), (early * PI) / 180),
              height,
              isLong,
            );
            for (const into of T.speedsIn)
              for (const round of T.speedsRound)
                for (const charge of T.charges)
                  for (const boosts of place.ship.startCharges > 0
                    ? T.boosts
                    : T.boosts.slice(0, 1))
                    yield {
                      ...PLAIN,
                      ...way,
                      star: number,
                      mark,
                      speeds: [into, round, T.speedOut],
                      charge,
                      isEarly: round < into,
                      boosts,
                    };
          }
  }
}

/**
 * The yardstick: straight to the star, round its near side at the speed that a ship enters with until it is charged,
 * and straight to the gate. All the ways that a pilot might fly just that, for the best of them to be the measure.
 */
export const obviousPlans = (place: Place): Plan[] =>
  place.stars.flatMap((star, i) => obviousAt(star, i));

function obviousAt(star: Star, number: number): Plan[] {
  const back = unit(star.start);
  const T = TUNING.obvious;
  const ways = T.turns.flatMap((turn) => {
    const near = swung(back, beside(back, star.gate), (turn * PI) / 180);
    return T.heights.map((height) => arc(star, near, height, false));
  });
  return ways.flatMap((way) =>
    T.speeds.flatMap((into) =>
      T.boosts.map(
        (boosts): Plan => ({
          ...PLAIN,
          ...way,
          star: number,
          speeds: [into, SHIP.entrySpeed, TUNING.speedOut],
          charge: 1,
          isEarly: true,
          boosts,
        }),
      ),
    ),
  );
}

/**
 * Whether a climb from `start` may go on from `now`. One that is bound keeps to its route. And where one corner is quicker,
 * a road round both stars would drift away from one of them, so it stays close to both.
 */
export const mayBecome = (start: Tried, now: Tried, isBound: boolean): boolean =>
  (!isBound || isSameRoute(start.shape, now.shape)) && (!isTwice(start) || isTwice(now));

interface Fast {
  pace: Pace;
  /** cu/s */
  speed: number;
}

/** Makes a plan better on a clock by small changes, large ones first. */
function climb(
  place: Place,
  start: Tried,
  clock: Clock,
  tries: number,
  seed: number,
  attempt: (plan: Plan, most: number) => Tried,
  isBound: boolean,
  within = Number.POSITIVE_INFINITY,
  above?: number,
  fast?: Fast,
): Tried {
  const rng = makeRng(seed);
  /** Behind `within`, and nearer to the star than `above`, it costs so much that a climb may begin there and comes in. */
  const tooDeep = (t: Tried): number =>
    above === undefined ? 0 : Math.max(0, above - depthOf(t), -spareOf(t));
  const cost = (t: Tried): number =>
    score(clock, t) +
    TUNING.outside * Math.max(0, score('ship', t) - within) +
    TUNING.tooDeep * tooDeep(t) +
    TUNING.tooSlow * (fast ? Math.max(0, fast.speed - paceOf(fast.pace, t)) : 0);
  /** A climb on both clocks tries all charges, as one for the ship's clock does. */
  const kind = within === Number.POSITIVE_INFINITY ? clock : 'ship';
  let best = start;
  let least = cost(start);
  const [far, near] = TUNING.stride as [number, number];
  /** Shorter toward the end, and now and then much shorter: a good place is often a narrow one. */
  const strideAt = (f: number, chance: number): number =>
    (far * (1 - f) + near * f) * exp(-TUNING.finer * chance);
  for (let i = 0; i < tries; i++) {
    const f = i / tries;
    // A plan that never came up short does not know yet what to do then, so that is tried first.
    let plan = i === 0 ? otherStay(best.plan) : best.plan;
    // Two changes at once get past what neither of them does alone.
    const changes = i === 0 ? 0 : rng.float() < TUNING.twice ? 2 : 1;
    for (let k = 0; k < changes; k++)
      plan = changed(place, plan, kind, strideAt(f, rng.float()), rng.float);
    // A flight that takes longer than the best so far need not be flown to its end.
    const now = attempt(plan, Math.min(LONGEST, least + 1));
    const seconds = cost(now);
    if (seconds >= least || !mayBecome(start, now, isBound)) continue;
    best = now;
    least = seconds;
  }
  return best;
}

const otherStay = (plan: Plan): Plan => ({
  ...plan,
  stays: plan.stays === 'round' ? 'stall' : 'round',
});

const TURNS = ['engine', 'sling', 'dodge'] as const;
/** The same plan with every other way to turn at the two ends of its arc. */
const withHelp = ({ plan }: Tried): Plan[] =>
  TURNS.flatMap((a) =>
    TURNS.map(
      (b): Plan => ({
        ...plan,
        turns: [a, b],
        second: plan.second && { ...plan.second, turns: [a, b] },
      }),
    ),
  ).slice(1);

function changed(
  { track: { arrival }, ship }: Place,
  plan: Plan,
  clock: Clock,
  stride: number,
  random: () => number,
): Plan {
  const T = TUNING;
  const some = () => 2 * random() - 1;
  const moved = (v: Vec): Vec => [
    v[0] + some() * stride,
    v[1] + some() * stride,
    v[2] + some() * stride,
  ];
  const share = 1 + some() * T.share * (stride / 100);
  const next: Plan = { ...plan };
  if (arrival && plan.mark && random() < T.marks) {
    const by = () => (some() * stride) / T.markStride;
    const [right, up] = plan.mark;
    next.mark = onRing(arrival, [right + by(), up + by()]);
    return next;
  }
  if (plan.second && random() < T.atSecond) {
    next.second = changedTurn(plan.second, moved, share, random);
    return next;
  }
  const what = random();
  if (what < 0.25) next.first = moved(plan.first);
  else if (what < 0.5) next.last = moved(plan.last);
  else if (what < 0.6) {
    next.first = moved(plan.first);
    next.last = moved(plan.last);
  } else if (what < 0.78) {
    const i = Math.floor(random() * 3) as 0 | 1 | 2;
    next.speeds = [...plan.speeds];
    next.speeds[i] = clamp(plan.speeds[i] * share, T.slowest, T.fastest);
  } else if (what < 0.86) {
    if (clock === 'finish') next.charge = plan.charge === 0 ? 1 : 0;
    else if (random() < 0.2) next.charge = plan.charge === 0 ? 2 : 0;
    else next.charge = clamp((plan.charge || 1) * share, 1, T.mostCharge);
  } else if (what < 0.91 || (what >= 0.96 && ship.startCharges === 0)) {
    const i = random() < 0.5 ? 0 : 1;
    const others = TURNS.filter((t) => t !== plan.turns[i]);
    next.turns = [...plan.turns];
    next.turns[i] = others[random() < 0.5 ? 0 : 1]!;
  } else if (what < 0.93) return otherStay(plan);
  else if (what < 0.95)
    next.brake = (['engine', 'reverse', 'stall'] as const)[Math.floor(random() * 3)]!;
  else if (what < 0.96) next.isEarly = !plan.isEarly;
  else {
    // Three boosts, wherever they are fired.
    next.boosts = [0, 0, 0];
    for (let i = 0; i < 3; i++) next.boosts[Math.floor(random() * 3) as 0 | 1 | 2] += 1;
  }
  return next;
}

/** The second turn with one small change. */
function changedTurn(
  turn: SecondTurn,
  moved: (v: Vec) => Vec,
  share: number,
  random: () => number,
): SecondTurn {
  const what = random();
  if (what < 0.3) return { ...turn, first: moved(turn.first) };
  if (what < 0.6) return { ...turn, last: moved(turn.last) };
  if (what < 0.75) return { ...turn, first: moved(turn.first), last: moved(turn.last) };
  if (what < 0.9)
    return { ...turn, speed: clamp(turn.speed * share, TUNING.slowest, TUNING.fastest) };
  const [a, b] = turn.turns;
  const other = TURNS[Math.floor(random() * TURNS.length)]!;
  return { ...turn, turns: random() < 0.5 ? [other, b] : [a, other] };
}

/** It turns twice, and goes close round both stars. */
const isTwice = ({ plan, shape }: Tried): boolean => plan.second !== null && shape.other !== 'none';

/** The best routes on a clock that turn once, and after them the best round both stars, so that neither crowds out the other. */
export function bestOf(all: readonly Tried[], clock: Clock, count: number): Tried[] {
  const once = all.filter((t) => !t.plan.second);
  const twice = all.filter(isTwice);
  return [
    ...routesOf(once, clock).slice(0, count),
    ...routesOf(twice, clock).slice(0, Math.ceil(count * TUNING.doubles)),
  ];
}

/** A piece of the work, which needs nothing but the track, so that several can be done at once. */
export type Job =
  | { kind: 'try'; plans: Plan[]; most?: number }
  | { kind: 'steady'; plans: Plan[]; starts: 'few' | 'all' }
  /** Several skills fly each plan from the middle of the starts. */
  | { kind: 'skills'; plans: Plan[]; skills: readonly Skill[] }
  /** `isBound`: it may only get better within its route. */
  | {
      kind: 'climb';
      plan: Plan;
      clock: Clock;
      tries: number;
      seed: number;
      who: Who;
      isBound: boolean;
      /** It should take no longer than this on the ship's clock, s. */
      within?: number;
      /** It should come no nearer than this to the surface of the star that the gate asks for, cu, and graze no star. */
      above?: number;
      /** It should go past the star at least so fast. */
      fast?: Fast;
    };

/** Does the jobs, in any order, and gives their results in the order of the jobs. */
export type Crew = (jobs: Job[]) => Promise<Tried[][]>;

export function work(place: Place, job: Job): Tried[] {
  if (job.kind === 'try') return job.plans.map((plan) => tryPlan(place, plan, PERFECT, job.most));
  if (job.kind === 'steady') {
    const starts = job.starts === 'all' ? STARTS : FEW_STARTS;
    return job.plans.map((plan) => trySteady(place, plan, starts));
  }
  if (job.kind === 'skills') return job.plans.map((plan) => trySkills(place, plan, job.skills));
  const attempt = (plan: Plan, most?: number): Tried => {
    if (job.who === 'steady') return trySteady(place, plan, FEW_STARTS);
    if (job.who === 'loose') return trySkills(place, plan, LOOSE);
    return tryPlan(place, plan, PERFECT, most);
  };
  return [
    climb(
      place,
      attempt(job.plan),
      job.clock,
      job.tries,
      job.seed,
      attempt,
      job.isBound,
      job.within,
      job.above,
      job.fast,
    ),
  ];
}

/** One after the other, here. */
export const alone =
  (place: Place): Crew =>
  async (jobs) =>
    jobs.map((job) => work(place, job));

/** Splits many plans into jobs of a few. */
export const inBatches = (plans: readonly Plan[], job: (plans: Plan[]) => Job): Job[] => {
  const jobs: Job[] = [];
  for (let i = 0; i < plans.length; i += TUNING.batch)
    jobs.push(job(plans.slice(i, i + TUNING.batch)));
  return jobs;
};

export interface Found {
  /** Routes of the perfect and of the steady pilot, best first on each clock. */
  perfect: Record<Clock, Tried[]>;
  steady: Record<Clock, Tried[]>;
}

/** Flies the coarse grid. It has no dice, so that several searches can begin with the same one. */
export async function flyGrid(place: Place, crew: Crew, effort: Effort): Promise<Tried[]> {
  const { times: often, height } = TUNING.charging;
  // By the star that takes the longest.
  const longest = place.stars.map(({ at, radius, start, gate }) => {
    const [x, y, z] = at(0);
    const light = lightOn(place, [x, y + radius + height, z], 0);
    return (length(start) + length(gate)) / TUNING.coarse + often / Math.max(0.01, light);
  });
  const most = Math.min(LONGEST, Math.max(...longest));
  const all = [...grid(place)].filter((_, i) => i % effort.sparse === 0);
  return (await crew(inBatches(all, (plans) => ({ kind: 'try', plans, most })))).flat();
}

/** Looks for the routes of a track: a coarse grid, then small changes to the best of each kind, for each clock. */
export async function searchRoutes(
  place: Place,
  crew: Crew = alone(place),
  effort: Effort = FULL,
  tell: (what: string) => void = () => {},
  grid?: readonly Tried[],
): Promise<Found> {
  const { seed } = effort;
  const coarse = [...(grid ?? (await flyGrid(place, crew, effort)))];
  tell(
    `coarse grid: ${coarse.filter((t) => t.flights[0]!.arrived).length} of ${coarse.length} arrive`,
  );
  const climbs = (from: Tried[], clock: Clock, tries: number, first: number, who: Who) =>
    from.map(
      ({ plan }, i): Job => ({
        kind: 'climb',
        plan,
        clock,
        tries,
        seed: first + i,
        who,
        isBound: false,
      }),
    );
  /** The same for both clocks at once. */
  const both = async (make: (clock: Clock) => Job[]): Promise<Record<Clock, Tried[]>> => {
    const [a, b] = [make('finish'), make('ship')];
    const all = await crew([...a, ...b]);
    return { finish: all.slice(0, a.length).flat(), ship: all.slice(a.length).flat() };
  };
  const helped = await both((c) =>
    inBatches(bestOf(coarse, c, effort.helped).flatMap(withHelp), (plans) => ({
      kind: 'try',
      plans,
    })),
  );
  const begun = [...coarse, ...helped.finish, ...helped.ship];
  const better = await both((c) =>
    climbs(bestOf(begun, c, effort.climbs), c, effort.tries, seed, 'perfect'),
  );
  const done = await both((c) =>
    climbs(bestOf(better[c], c, effort.finals), c, effort.finalTries, seed / 2, 'perfect'),
  );
  // The leaders set out several more times, each with other dice.
  const again = await both((c) =>
    Array.from({ length: effort.rounds }, (_, i) =>
      climbs(
        bestOf(done[c], c, effort.leaders),
        c,
        effort.finalTries,
        seed + (i + 1) * effort.finals,
        'perfect',
      ),
    ).flat(),
  );
  const pool = [...done.finish, ...done.ship, ...again.finish, ...again.ship];
  const tellBest = (who: string, of: readonly Tried[]): void => {
    for (const c of CLOCKS) {
      const [best] = routesOf(of, c);
      tell(`${c} clock, ${who}: ${best ? `${score(c, best).toFixed(2)} s` : 'none arrives'}`);
    }
  };
  tellBest('perfect', pool);

  // What a perfect pilot found, and the plainer plans that it began with, are tried by the steady one.
  const plain = await both((c) =>
    inBatches(
      [...pool, ...bestOf(coarse, c, effort.climbs)].map((t) => t.plan),
      (plans) => ({ kind: 'steady', plans, starts: 'few' }),
    ),
  );
  const firm = await both((c) =>
    climbs(bestOf(plain[c], c, effort.steadyClimbs), c, effort.steadyTries, seed, 'steady'),
  );
  const held = await both((c) =>
    inBatches(
      routesOf(firm[c], c).map((t) => t.plan),
      (plans) => ({ kind: 'steady', plans, starts: 'all' }),
    ),
  );
  const calm = [...held.finish, ...held.ship];
  tellBest('steady', calm);
  return {
    perfect: { finish: routesOf(pool, 'finish'), ship: routesOf(pool, 'ship') },
    steady: { finish: routesOf(calm, 'finish'), ship: routesOf(calm, 'ship') },
  };
}
