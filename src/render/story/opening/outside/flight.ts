import { CatmullRomCurve3, Vector3 } from 'three';
import type { Flown } from '../../attack/stage';

/** How the small ships fly in the opening film. A way is a list of places, each with the second at which it is passed. */
const TUNING = {
  /** How far ahead on its way a ship looks, in seconds. */
  ahead: 0.06,
  /** How hard it leans into a turn, how far at most, and over how many seconds the turn is measured. */
  lean: { by: 0.85, most: 1.25, over: 0.35 },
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
