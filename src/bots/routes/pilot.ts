import { acos, clamp, cos, PI, sin, TAU } from '@/core/dmath';
import { flight, map, momentum } from '@/sim';
import { push } from '@/sim/modes/ring-race/pilots';
import { across, beside, dot, length, minus, plus, swung, times, unit, type Vec } from './maths';
import { fromStar, lightOn, type Mark, type Place } from './track';

/** What helps the nose and the engine to turn the ship. */
export type TurnBy = 'engine' | 'sling' | 'dodge';

/** A turn round one more star, before the gate. Its places are seen from that star, cu. */
export interface SecondTurn {
  star: number;
  first: Vec;
  last: Vec;
  isLong: boolean;
  /** From the first star to here and round it, cu/s. */
  speed: number;
  turns: [first: TurnBy, last: TurnBy];
}

/** One way to fly a track, as a few numbers that a search can change. Places are seen from the star that it turns round, cu. */
export interface Plan {
  /** Where it arrives, or null for the computer's own place. */
  mark: Mark | null;
  /** The number of that star. */
  star: number;
  /** Where the ship comes to the star, and where it leaves it. In between it goes round in an arc. */
  first: Vec;
  last: Vec;
  /** The arc is the longer of the two, and goes round so many times more. */
  isLong: boolean;
  laps: number;
  /** Speeds on the way in, round the star and on the way out, cu/s. `FLAT_OUT` or more is as fast as it goes. */
  speeds: Vec;
  /** It stays in the light until it will have this much at the gate. 0: it leaves at `last`, whatever it has. */
  charge: number;
  /** What it does while it has too little on the way out: it goes round once more, or stalls and lingers where it is. */
  stays: 'round' | 'stall';
  /** How it slows down, and whether it does so before it is at the star. */
  brake: 'engine' | 'reverse' | 'stall';
  isEarly: boolean;
  /** How it turns as it comes to the star, and as it leaves. */
  turns: [first: TurnBy, last: TurnBy];
  /** Boosts on the way in, round the star and on the way out. */
  boosts: Vec;
  /** Where it goes from there, if not straight to the gate. */
  second: SecondTurn | null;
}

/** How well a plan is flown. */
export interface Skill {
  /** Acts this much late, s. */
  delay: number;
  /** Aims so many degrees off, to a side that `turn` (0 to 1) says. */
  aim: number;
  turn?: number;
  /** Flies this share of the planned speeds. */
  share: number;
}

export const PERFECT: Readonly<Skill> = { delay: 0, aim: 0, share: 1 };

/** A pilot who plans this speed, cu/s, does not hold it but goes on past it, as in a stream of gas that flows faster. */
export const FLAT_OUT = 600;

const TUNING = {
  /** Flat out it always wants so much more than it has, cu/s. More would leave the engine too little to steer with. */
  more: 60,
  /** An arc is flown from place to place, at most so many degrees apart. */
  arc: 50,
  /** So near is there, cu. Going away again from within `passed` is as good. */
  room: 60,
  passed: 250,
  /** It makes good a change of velocity in so many seconds, and leaves smaller pushes than this alone, cu/s². */
  settle: 0.4,
  slack: 50,
  /** What the pilot counts on to slow down in time, cu/s², and what a stall takes besides, cu/s. */
  slows: { engine: 95, reverse: 50, stall: 95 },
  stallTakes: 170,
  /** So much faster than it wants to be, cu/s, it stalls, or lets the reverse thruster go again. */
  stallOver: 120,
  reverseOver: 15,
  /** The nose is near enough to the way for a boost (cosine). */
  boostAim: 0.985,
  /** The nose leans far enough to the side for the sling to go there (cosine). It lets go within `slingMiss` cu of the
   * way or when it has turned past it, and gives up after so many seconds. A smaller turn than `slingTurn` (cosine) needs none. */
  slingSide: 0.98,
  slingMiss: 60,
  slingLongest: 1.6,
  slingTurn: 0.94,
  /** Clear of the star's surface by so much is clear, cu. */
  clear: 30,
  /** A ship that stalls for more light creeps on toward the gate at this speed, cu/s, until it has enough. */
  linger: 60,
  /**
   * While it goes round for more light it steers back over so many cu, no faster than the pull and this share of its thrust
   * can hold. It leaves unless the gate lies behind it (cosine), and thinks about that every so many steps.
   */
  lane: 120,
  hold: 0.8,
  leave: -0.2,
  think: 12,
  /** Places at which it adds up the light of the way out, and how fast it takes itself to be there on average. */
  samples: 12,
};

interface Stop {
  /** Seen from its star, but the last one is the gate, and is where it is on the map. */
  at: Vec;
  star: number;
  /** How fast it goes there, cu/s, and which part of the plan this is: in, round or out. */
  speed: number;
  part: 0 | 1 | 2;
  /** How it turns once it is there. */
  turn: TurnBy;
}

/** What the pilot decides, before its hands are late. */
interface Will {
  way: Vec;
  thrust: boolean;
  reverse: boolean;
  sling: boolean;
  stall: boolean;
  /** A dodge toward `way`. */
  dodge: boolean;
  boost: boolean;
}

/** The places of an arc round a star. It comes to the first of them at the speed `into`. */
function arcOf(
  { star, first, last, isLong, turns }: Pick<Plan, 'star' | 'first' | 'last' | 'isLong' | 'turns'>,
  laps: number,
  into: Pick<Stop, 'speed' | 'part'>,
  speed: number,
): Stop[] {
  const [a, b] = [unit(first), unit(last)];
  const short = acos(clamp(dot(a, b), -1, 1));
  const side = times(beside(a, b), isLong ? -1 : 1);
  const angle = (isLong ? TAU - short : short) + laps * TAU;
  const pieces = Math.max(1, Math.ceil(angle / ((TUNING.arc * PI) / 180)));
  const [from, to] = [length(first), length(last)];
  const stops: Stop[] = [{ ...into, star, at: first, turn: turns[0] }];
  for (let i = 1; i <= pieces; i++) {
    const f = i / pieces;
    const at = times(swung(a, side, angle * f), from + (to - from) * f);
    stops.push({ star, at, speed, part: 1, turn: i === pieces ? turns[1] : 'engine' });
  }
  return stops;
}

function stopsOf({ gate }: Place, plan: Plan): Stop[] {
  const { star, laps, speeds, second } = plan;
  const stops = arcOf(plan, laps, { speed: speeds[0], part: 0 }, speeds[1]);
  if (second) stops.push(...arcOf(second, 0, { speed: second.speed, part: 1 }, second.speed));
  stops.push({ star: second?.star ?? star, at: gate, speed: speeds[2], part: 2, turn: 'engine' });
  return stops;
}

/** Flies a plan with the ship's own controls. */
export function routePilot(place: Place, plan: Plan, skill: Skill = PERFECT): momentum.Pilot {
  const late = Math.round(skill.delay / flight.STEP_SECONDS);
  const decide = planner(place, plan, skill);
  const seen: Will[] = [];
  return (s) => {
    seen.push(decide(s));
    const will = seen.length > late ? seen.shift()! : seen[0]!;
    const { way, thrust, reverse, sling, stall, boost, dodge } = will;
    if (dodge && s.dodgeReady >= 1 && !s.dodgeWasDown) {
      // Along the wings and the roof, as the model asks for it.
      const [pitch, yaw] = unit([dot(way, s.up), dot(way, s.right), 0]);
      return { ...momentum.idle(), pitch, yaw, dodge: true };
    }
    const hands = push(s, way);
    // The stick has to be let go for the press that stalls.
    if (stall && s.dodgeReady >= 1 && !s.dodgeWasDown) return { ...momentum.idle(), dodge: true };
    return {
      ...hands,
      pitch: clamp(hands.pitch, -1, 1),
      yaw: clamp(hands.yaw, -1, 1),
      thrust: hands.thrust && thrust && s.stall <= 0,
      reverse,
      sling,
      boost: boost && !s.boostWasDown,
    };
  };
}

function planner(place: Place, plan: Plan, skill: Skill): (s: momentum.Flight) => Will {
  const stops = stopsOf(place, plan);
  const boosts = [...plan.boosts];
  const off = cos((skill.aim * PI) / 180);
  const offSide = sin((skill.aim * PI) / 180);
  const turn = (skill.turn ?? 0) * TAU;
  let on = 0;
  let last = Number.POSITIVE_INFINITY;
  let round: Stop | null = null;
  let steps = 0;
  let isEnough = false;
  let slungAt: number | null = null;
  let isDodging = false;
  let isSaving = false;
  let hasStalled = false;
  let charges = Number.POSITIVE_INFINITY;

  /** The star that it leaves for the gate, and round which it goes for more light. */
  const lastStar = plan.second?.star ?? plan.star;
  const seenFrom = (star: number, s: momentum.Flight): Vec => fromStar(place.stars[star]!, s);
  /** From the ship to a stop. */
  const wayTo = ({ at, part, star }: Stop, s: momentum.Flight): Vec =>
    part === 2 ? minus(at, [s.x, s.y, s.z]) : minus(at, seenFrom(star, s));

  /** Goes on to the next stop, or round the star for more light. */
  const next = (s: momentum.Flight): Stop => {
    const here = seenFrom(lastStar, s);
    let stop = round ?? stops[on]!;
    if (stop.part === 2 || round) {
      // On the way out: is there light enough, and is the star out of the way?
      if (steps % TUNING.think === 0) isEnough = isDone(place, plan, s);
      steps += 1;
      const out = stops.at(-1)!;
      isSaving = !isEnough && !round && plan.stays === 'stall' && isClear(place, s);
      if (isSaving) return { ...out, speed: TUNING.linger };
      if (isEnough) {
        if (round) last = Number.POSITIVE_INFINITY;
        round = null;
        return out;
      }
      const side = beside(unit(here), [s.vx, s.vy, s.vz]);
      const far = length(stops.at(-2)!.at);
      const back = clamp((far - length(here)) / TUNING.lane, -1, 1);
      const way = plus(side, unit(here), back);
      const most = Math.sqrt((TUNING.hold * s.tuning.thrust + length(pullOn(s))) * far);
      round = {
        star: lastStar,
        at: plus(here, unit(way), far),
        speed: Math.min(plan.second?.speed ?? plan.speeds[1], most),
        part: 1,
        turn: 'engine',
      };
      return round;
    }
    const far = length(wayTo(stop, s));
    if (far < TUNING.room || (far > last && far < TUNING.passed)) {
      on += 1;
      last = Number.POSITIVE_INFINITY;
      if (stop.turn === 'sling') slungAt = s.seconds;
      isDodging = stop.turn === 'dodge';
      stop = stops[on]!;
    } else last = far;
    return stop;
  };

  return (s) => {
    const stop = next(s);
    const v: Vec = [s.vx, s.vy, s.vz];
    const speed = length(v);
    const here = seenFrom(lastStar, s);
    const way = wayTo(stop, s);
    let to = unit(way);
    if (skill.aim > 0) {
      const side = beside(to, [0, 1, 0]);
      const other = unit(across([to[1], to[2], to[0]], to));
      to = unit(plus(plus(times(to, off), side, offSide * cos(turn)), other, offSide * sin(turn)));
    }
    const planned = speedNow(plan, stops, stop, on, length(way)) * skill.share;
    const wanted = planned >= FLAT_OUT ? Math.max(planned, speed + TUNING.more) : planned;
    let need = plus(times(minus(times(to, wanted), v), 1 / TUNING.settle), pullOn(s), -1);
    // On a circle the way bends all the time.
    if (round) need = plus(need, here, -(speed * speed) / dot(here, here));
    const over = speed - wanted;
    const will: Will = {
      way: need,
      thrust: length(need) > TUNING.slack,
      reverse: false,
      sling: false,
      stall: plan.brake === 'stall' && over > TUNING.stallOver,
      dodge: isDodging,
      boost: false,
    };
    if (plan.brake === 'reverse' && over > TUNING.reverseOver && dot(v, to) > 0) {
      will.reverse = dot(s.nose, v) > 0;
      will.thrust = false;
      // The jets push back along the nose, so it leans to the outside of the bend that is wanted.
      will.way = minus(times(v, 2 / speed), to);
    }
    // One press, and none at all if there is nothing to dodge with.
    if (isDodging) {
      isDodging = false;
      return { ...will, stall: false, reverse: false };
    }
    if (isSaving) {
      // One press takes most of the speed off, and the engine the rest.
      const stall = !hasStalled && s.dodgeReady >= 1 && speed > TUNING.stallTakes;
      hasStalled ||= s.stall > 0;
      return { ...will, stall, reverse: false };
    }
    if (slungAt !== null) {
      const turned = swing(s, v, way, s.seconds - slungAt);
      if (turned) return { ...will, stall: false, reverse: false, ...turned };
      slungAt = null;
    }
    // Late hands must not spend two boosts where one was meant.
    const isFired = s.boostCharges < charges;
    if (isFired && charges !== Number.POSITIVE_INFINITY) boosts[stop.part]! -= 1;
    charges = s.boostCharges;
    if (boosts[stop.part]! > 0 && over < 0 && dot(s.nose, to) > TUNING.boostAim) will.boost = true;
    return will;
  };
}

function pullOn(s: momentum.Flight): Vec {
  const pull: Vec = [0, 0, 0];
  for (const p of s.leg.pulls ?? []) map.addPull(p, s, pull);
  return pull;
}

/** What the pilot does to turn onto `way` with the sling, or null once it is done. */
function swing(
  s: momentum.Flight,
  v: Vec,
  way: Vec,
  seconds: number,
): Pick<Will, 'way' | 'thrust' | 'sling'> | null {
  const ahead = unit(v);
  const along = dot(way, ahead);
  const aside = plus(way, ahead, -along);
  const isOnLine = along > 0 && (length(aside) < TUNING.slingMiss || along > 0.998 * length(way));
  if (isOnLine || seconds > TUNING.slingLongest) return null;
  if (s.sling) return { way, thrust: false, sling: true };
  if (along > TUNING.slingTurn * length(way)) return null;
  const lean = across(s.nose, ahead);
  const isReady =
    s.slingWait <= 0 && !s.slingWasDown && dot(unit(lean), unit(aside)) > TUNING.slingSide;
  return { way, thrust: false, sling: isReady };
}

/** The speed for now: that of the stretch, or less when the next one is slower and the pilot slows down in time. */
function speedNow(plan: Plan, stops: Stop[], stop: Stop, on: number, far: number): number {
  const after = stops[on + 1];
  if (!plan.isEarly || stop.part === 2 || !after || after.speed >= stop.speed) return stop.speed;
  const end = after.speed + (plan.brake === 'stall' ? TUNING.stallTakes : 0);
  return Math.min(stop.speed, Math.sqrt(end * end + 2 * TUNING.slows[plan.brake] * far));
}

/** No star stands between the ship and the gate. */
function isClear({ gate, stars }: Place, s: momentum.Flight): boolean {
  const way = minus(gate, [s.x, s.y, s.z]);
  return stars.every((star) => {
    const here = fromStar(star, s);
    const along = clamp(-dot(here, way) / dot(way, way), 0, 1);
    const clear = length(plus(here, way, along));
    return clear >= Math.min(length(here), star.radius + TUNING.clear);
  });
}

/** It will have light enough at the gate if it leaves now, and the star does not stand in the way. */
function isDone(place: Place, plan: Plan, s: momentum.Flight): boolean {
  if (plan.charge === 0) return true;
  if (!isClear(place, s)) return false;
  const here: Vec = [s.x, s.y, s.z];
  const way = minus(place.gate, here);
  const long = length(way);
  const now = Math.max(1, length([s.vx, s.vy, s.vz]));
  if (dot(way, [s.vx, s.vy, s.vz]) < TUNING.leave * long * now) return false;
  if (s.charge >= plan.charge) return true;
  // Squeezed toward the ship, where the light is strong.
  let light = 0;
  let from = 0;
  const push = s.tuning.thrust;
  for (let i = 1; i <= TUNING.samples; i++) {
    const f = (i * i) / (TUNING.samples * TUNING.samples);
    const mid = (from + f) / 2;
    const speed = Math.min(plan.speeds[2], Math.sqrt(now * now + push * mid * long));
    light += (lightOn(place, plus(here, way, mid), s.t) * (f - from) * long) / speed;
    from = f;
  }
  return s.charge + light >= plan.charge;
}
