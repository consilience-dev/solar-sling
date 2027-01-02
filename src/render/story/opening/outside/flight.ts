import { CatmullRomCurve3, Quaternion, Vector3 } from 'three';
import type { Flown } from '../../attack/stage';

/** How the small ships fly in the opening film. A way is a list of places, each with the second at which it is passed. */
const TUNING = {
  /** How far ahead on its way a ship looks, in seconds. */
  ahead: 0.06,
  /** How hard it leans into a turn, how far at most, and over how many seconds the turn is measured. */
  lean: { by: 0.85, most: 1.25, over: 0.35 },
  /**
   * How an expert flies. The way is softened over `soft` seconds. The nose points where the ship will be going `leads`
   * seconds later, so that it slides sideways through a turn until its engines catch it. It rolls `rolls` seconds before
   * the turn, within `snaps` seconds once it has room, its roof toward the inside, as if it weighed `level` units a second squared. `push`: what its engines show.
   */
  expert: {
    soft: 0.14,
    leads: 0.24,
    rolls: 0.16,
    level: 7,
    over: 0.1,
    snaps: 0.22,
    push: { rest: 0.5, per: 14, most: 3 },
  },
} as const;
export type Way = readonly (readonly [second: number, x: number, y: number, z: number])[];

/** A ship on its way. Before the first second of the way and after its last it is not there. */
export function flight(way: Way): (s: number) => Flown | undefined {
  const places = way.map(([, x, y, z]) => new Vector3(x, y, z));
  const curve = new CatmullRomCurve3(places, false, 'centripetal');
  const [first, last] = [way[0]![0], way[way.length - 1]![0]];
  // The speed changes softly from one leg to the next.
  const slope = way.map((_, i) => {
    const [a, b] = [Math.max(0, i - 1), Math.min(way.length - 1, i + 1)];
    return (b - a) / (way[b]![0] - way[a]![0]);
  });
  const along = (s: number) => {
    const t = Math.min(last, Math.max(first, s));
    const i = Math.min(
      way.length - 2,
      Math.max(
        0,
        way.findLastIndex((k) => t >= k[0]),
      ),
    );
    const long = way[i + 1]![0] - way[i]![0];
    const k = (t - way[i]![0]) / long;
    const [k2, k3] = [k * k, k * k * k];
    const u =
      i * (2 * k3 - 3 * k2 + 1) +
      slope[i]! * long * (k3 - 2 * k2 + k) +
      (i + 1) * (3 * k2 - 2 * k3) +
      slope[i + 1]! * long * (k3 - k2);
    return Math.min(1, Math.max(0, u / (way.length - 1)));
  };
  const at = (s: number) => curve.getPoint(along(s));
  const nose = (s: number) => {
    const t = Math.min(last - TUNING.ahead, Math.max(first, s));
    return at(t + TUNING.ahead)
      .sub(at(t))
      .normalize();
  };
  return (s) => {
    if (s < first || s > last) return undefined;
    const { by, most, over } = TUNING.lean;
    const [was, is] = [nose(s - over), nose(s + over)];
    // To the left is above zero.
    const turns = (was.z * is.x - was.x * is.z) / over;
    const place = at(s);
    return {
      at: place,
      ahead: place.clone().add(nose(s)),
      lean: Math.max(-most, Math.min(most, turns * by)),
    };
  };
}

/** How far something leans that looks one way and has its roof another way: see `follow` in stage.ts. */
export function leanOf(ahead: Vector3, up: Vector3): number {
  const side = new Vector3(0, 1, 0).cross(ahead).normalize();
  const level = ahead.clone().cross(side);
  return Math.atan2(up.dot(side), up.dot(level));
}
export interface Flying extends Flown {
  /** How hard its engines push: 1 is as in the older film. */
  push: number;
}
/** Where its nose points from a second on, whatever way it moves: it swings there in `takes` seconds. */
export interface Swing {
  from: number;
  takes: number;
  way: Vector3;
}
/** The same way, flown by an expert. Its wings stay level until `free`, where the way is too narrow to roll. */
export function swoop(
  way: Way,
  { swings = [], free = -99 }: { swings?: readonly Swing[]; free?: number } = {},
): (s: number) => Flying | undefined {
  const { soft, leads, rolls, level, over, snaps, push } = TUNING.expert;
  const raw = flight(way);
  const [first, last] = [way[0]![0], way[way.length - 1]![0]];
  const inside = (s: number) => Math.min(last, Math.max(first, s));
  const shares = [-1, -0.5, 0, 0.5, 1].map((k) => [k * soft, Math.exp(-2 * k * k)] as const);
  const whole = shares.reduce((n, [, w]) => n + w, 0);
  const at = (s: number) => {
    const sum = new Vector3();
    for (const [by, w] of shares) sum.addScaledVector(raw(inside(s + by))!.at, w / whole);
    return sum;
  };
  const speed = (s: number) => {
    const [a, b] = [inside(s - over / 2), inside(s + over / 2)];
    return at(b)
      .sub(at(a))
      .divideScalar(b - a);
  };
  const pull = (s: number) => {
    const t = Math.min(last - over, Math.max(first + over, s));
    return speed(t + over)
      .sub(speed(t - over))
      .divideScalar(2 * over);
  };
  const nose = (s: number) => {
    const ahead = speed(Math.min(last - over, s + leads)).normalize();
    for (const { from, takes, way: to } of swings) {
      const k = Math.min(1, Math.max(0, (s - from) / takes));
      if (k <= 0) continue;
      // It starts and stops hard, as thrusters do.
      const turn = new Quaternion().setFromUnitVectors(ahead, to.clone().normalize());
      ahead.applyQuaternion(new Quaternion().slerp(turn, k * k * (3 - 2 * k)));
    }
    return ahead;
  };
  return (s) => {
    if (s < first || s > last) return undefined;
    const [place, ahead, force] = [at(s), nose(s), pull(s)];
    const k = Math.min(1, Math.max(0, (s - free) / snaps));
    const up = pull(s + rolls)
      .multiplyScalar(k * k * (3 - 2 * k))
      .add(new Vector3(0, level, 0));
    up.addScaledVector(ahead, -up.dot(ahead)).normalize();
    return {
      ...{ at: place, ahead: place.clone().add(ahead), lean: leanOf(ahead, up) },
      push: Math.min(push.most, Math.max(0, push.rest + force.dot(ahead) / push.per)),
    };
  };
}
