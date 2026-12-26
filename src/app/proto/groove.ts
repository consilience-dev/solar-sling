/**
 * What a pilot has to see beside a fed star before it can hold the ship: how high over the plane the ship is and will be,
 * whether it falls too fast, and while it is held, where the stick has to go to climb out over the rim.
 */

import type { GrooveSign, GrooveVerdict } from '@/render/momentum/groove-sign';
import { map, type momentum } from '@/sim';
import { bobOf, flyAhead, GROOVE_HIGH, type PathPoint, spotIn } from '@/sim/map';
import { type Climb, isEarly, isSkimming, isSteady, isToSteady, type Lap } from './laps';
import { bowlLine } from './loop';

type Flight = Readonly<momentum.Flight>;

const TUNING = {
  /** While it is held the scale shows how high the ship will be in so long, s. */
  soon: 0.25,
  /** The way in is judged from so far off the middle of the star, in widths of the rim. */
  from: 3,
  /** It is called in only with something to spare, as a share of the most that the groove holds. */
  sure: 0.97,
  /** How big the bounce is stands there for so long after the catch, s. */
  bounceTold: 1.2,
  /** A ship that rises or falls slower than this is at the turn of its swing, cu/s. */
  still: 12,
  /** It is looked for within so long: more than half a swing, s. */
  swing: 1.2,
};

/** The hands-off way of the ship, and how long ago it began, s. */
interface Way {
  places: readonly PathPoint[];
  since: number;
}

/** What the star makes of a catch: how far the ship will swing off the plane, cu, and when that was. */
export interface Bounce {
  size: number;
  t: number;
}

interface Hands {
  invertPitch: boolean;
}

const dot = (a: momentum.Dir, b: momentum.Dir): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The reading, or null where there is no groove to come to: away from such a star, and once it has let the ship go. */
export function grooveOf(
  s: Flight,
  way: Way | null,
  isBlocked: boolean,
  { invertPitch }: Hands,
  bounce: Bounce | null = null,
  lap: Lap | null = null,
): GrooveSign | null {
  const { whirlpool: w, destination } = s.leg;
  if (!w || s.outcome !== null) return null;
  const { high, wide } = spotIn(w, s);
  const n = w.normal;
  const lifts = dot([s.vx, s.vy, s.vz], n);
  const base = { high, reach: GROOVE_HIGH, normal: n, bounce: null };
  if (s.hold) {
    // The gate is on one side of the plane, and that is the way out.
    const side = spotIn(w, destination).high < 0 ? -1 : 1;
    const back = side * dot(s.up, n);
    const next = high + lifts * TUNING.soon;
    const isMissed = lap?.clears === false;
    const isClear = !isMissed && !isBlocked && way !== null && isOver(s, way.places, side);
    const isTold = bounce !== null && s.t - bounce.t < TUNING.bounceTold;
    const steadies = !isTold && !isClear && lap !== null && isToSteady(lap);
    const swing = steadies ? lap.swing : null;
    const waits = !steadies && !isClear && !isMissed && lap !== null && isEarly(lap);
    // Against the swing: down as the ship rises. At the turn of the swing there is nothing to push against.
    const push = !steadies ? 1 : Math.abs(lifts) < TUNING.still ? 0 : -side * Math.sign(lifts);
    return {
      ...{ ...base, next, crosses: null, isClear, bounce: isTold ? bounce.size : swing },
      ...(steadies && { steadies }),
      ...(isMissed && { isMissed }),
      ...(waits && { waits: isSteady(lap) ? 'steady' : 'swinging' }),
      verdict: next > GROOVE_HIGH ? 'high' : next < -GROOVE_HIGH ? 'low' : 'in',
      // A stick that is pulled back lifts the nose, unless the player has turned that round.
      stick:
        isClear || waits || push === 0
          ? null
          : { right: push * side * dot(s.right, n), up: push * (invertPitch ? back : -back) },
    };
  }
  if (!way || s.slingSeconds > 0 || wide > TUNING.from * w.rim) return null;
  const beside = nearest(s, way);
  if (!beside) return null;
  const { next, falls, crosses } = beside;
  let verdict: GrooveVerdict = 'in';
  if (next > GROOVE_HIGH) verdict = 'high';
  else if (next < -GROOVE_HIGH) verdict = 'low';
  else if (bobOf(s, next, falls) > TUNING.sure * GROOVE_HIGH) verdict = 'steep';
  return { ...base, next, crosses, verdict, isClear: null, stick: null };
}

/** The stick that lifts a held ship out of the bowl on the side of the gate, as the ship is rolled now. */
export function climbOf(s: Flight): Climb {
  const { whirlpool: w, destination } = s.leg;
  if (!w) return { pitch: 1, yaw: 0 };
  const side = spotIn(w, destination).high < 0 ? -1 : 1;
  return { pitch: side * dot(s.up, w.normal), yaw: side * dot(s.right, w.normal) };
}

/** The bounce of a ship that a fed star has caught just now, flown ahead with the stick let go, or null at any other star. */
export function bounceOf(s: Flight): Bounce | null {
  const { whirlpool: w } = s.leg;
  if (!w || !s.hold) return null;
  const off = (at: Flight | PathPoint): number => Math.abs(spotIn(w, at).high);
  const way = [...flyAhead(s, TUNING.swing, { sling: true, thrust: s.thrusting })];
  const highs = way.filter(({ pull }) => pull !== undefined).map(off);
  // Where it turns back to the plane. What it comes in with is not yet the bounce.
  const turns = highs.filter((h, i) => i > 0 && h > highs[i - 1]! && h >= (highs[i + 1] ?? h));
  return { size: Math.max(...(turns.length > 0 ? turns : [off(s)])), t: s.t };
}

/** Whether the way goes out over the rim on that side of the plane, and clear of the gas there. Under it there is no gate. */
function isOver(s: Flight, places: readonly PathPoint[], side: number): boolean {
  const w = s.leg.whirlpool!;
  const out = places.map((p) => spotIn(w, p)).find(({ wide }) => wide > w.rim);
  return out !== undefined && side * out.high > 0 && !isSkimming(s, places);
}

/** Where the way comes nearest to the star: how high that is, how fast it moves off the plane there, and where it went through. */
function nearest(
  s: Flight,
  { places, since }: Way,
): { next: number; falls: number; crosses: momentum.Dir | null } | null {
  const w = s.leg.whirlpool!;
  const n = w.normal;
  const first = places.findIndex(({ seconds }) => seconds > since);
  const [before, after] = [places[first - 1], places[first]];
  if (!before || !after) return null;
  const on = (since - before.seconds) / (after.seconds - before.seconds);
  const highs = places.map((p) => spotIn(w, p).high);
  const rate = (i: number): number =>
    (highs[i]! - highs[i - 1]!) / (places[i]!.seconds - places[i - 1]!.seconds);
  // What the pilot has done since then goes on straight.
  const off = spotIn(w, s).high - (highs[first - 1]! + on * (highs[first]! - highs[first - 1]!));
  const more = dot([s.vx, s.vy, s.vz], n) - rate(first);
  const highAt = (i: number): number => highs[i]! + off + more * (places[i]!.seconds - since);
  let best = -1;
  let least = spotIn(w, s).wide;
  for (let i = first; i < places.length; i++) {
    const { wide } = spotIn(w, places[i]!);
    if (wide < least) [best, least] = [i, wide];
  }
  // It is past the star already, or never comes over the bowl.
  if (best < 0 || least > w.rim) return null;
  let crosses: momentum.Dir | null = null;
  for (let i = first + 1; i < places.length && !crosses; i++) {
    const [a, b] = [highAt(i - 1), highAt(i)];
    if (a <= 0 || b > 0) continue;
    const [p, q] = [places[i - 1]!, places[i]!];
    const f = a / (a - b);
    const at = [p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, p.z + (q.z - p.z) * f] as const;
    // On the plane itself, also where the pilot has moved the way since.
    const { high } = spotIn(w, { x: at[0], y: at[1], z: at[2] });
    crosses = [at[0] - high * n[0], at[1] - high * n[1], at[2] - high * n[2]];
  }
  return { next: highAt(best), falls: rate(best) + more, crosses };
}

/** What to do about it in a few words, or null. SLING is the button. */
export function grooveLine(s: Flight, sign: GrooveSign | null): string | null {
  const line = bowlLine(s);
  if (!sign || s.hold || s.sling || line?.startsWith('You are heading')) return line;
  const { verdict } = sign;
  // The engine still lifts a ship whose nose is up.
  if (verdict === 'high')
    return `Too high for the ring. Nose down${s.thrusting ? ', or stop the burn' : ' and burn'}`;
  if (verdict === 'low') return 'Too low for the ring. Lift the nose and burn';
  if (verdict === 'steep') return 'Falling too fast for the star to hold. Lift the nose and burn';
  if (s.holdWaits) return 'Keep holding. The star is about to catch you';
  return map.isGateOpen(s) ? line : 'Level on the ring. Hold SLING';
}
