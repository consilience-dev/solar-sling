/**
 * A lap round a fed star, for the pilot who is held by it: how far the ship swings over and under the plane, when the gate
 * comes ahead, and whether a ship that lifts out then clears the rim.
 */

import type { momentum } from '@/sim';
import { densityAt, flyAhead, type PathPoint, slowedBy, spotIn } from '@/sim/map';

type Flight = Readonly<momentum.Flight>;

const TUNING = {
  /** The swing is worth a word from so far off the plane on, cu. */
  swings: 8,
  /** A lift for this pass is judged from so long before the gate comes ahead, s, and is told no later than this. */
  look: 1.1,
  late: 0.15,
  /** How long before the gate comes ahead a pilot may begin to lift, s: one of these has to clear the rim. */
  lifts: [0.7, 0.5, 0.35, 0.2],
  /** After it the ship is flown on with the engine for so long at most, s, or until it is so many widths of the rim away. */
  out: 1.6,
  far: 1.6,
  /** Over the rim the thin gas may take so much speed on the way out, cu/s. A ship that skims the top loses hundreds. */
  skims: 60,
  /** Whoever leaves within so long is not taught to steady the ship first, s. */
  leaves: 1.3,
  /** The arrow that lifts the ship out shows from so long before the gate comes ahead, s: a hand's delay and a lift. */
  lift: 0.6,
  /** The way points at the gate within this angle, as a cosine. */
  ahead: 0.985,
};

/** A stick held somewhere. */
export type Climb = Readonly<{ pitch: number; yaw: number }>;

/** What this lap will come to. */
export interface Lap {
  /** The furthest that the ship will swing off the plane with the stick let go, cu. */
  swing: number;
  /** In how many seconds the way of the ship points at the gate, or null if that is farther off than was looked. */
  gateIn: number | null;
  /** Whether a lift before that clears the rim, or null while it is too early to say. */
  clears: boolean | null;
}

/** `places` is the way of the held ship with the stick let go, and `climb` the stick that lifts it out. */
export function lapOf(s: Flight, places: readonly PathPoint[], climb: Climb): Lap | null {
  const w = s.leg.whirlpool;
  if (!w || !s.hold || places.length < 3) return null;
  const held = places.filter(({ pull }) => pull !== undefined);
  const highs = held.map((p) => Math.abs(spotIn(w, p).high));
  const turns = highs.filter((h, i) => i > 0 && h > highs[i - 1]! && h >= (highs[i + 1] ?? h));
  const swing = Math.max(0, ...(turns.length > 0 ? turns : highs));
  const gateIn = gateAhead(s, held);
  const isSoon = gateIn !== null && gateIn <= TUNING.look && gateIn >= TUNING.late;
  return { swing, gateIn, clears: isSoon ? canClear(s, gateIn, climb) : null };
}

/** Whether to teach steadying: the swing is large, and there is time for it, or this pass is lost to it already. */
export const isToSteady = ({ swing, gateIn, clears }: Readonly<Lap>): boolean =>
  swing > TUNING.swings && (gateIn === null || gateIn > TUNING.leaves || clears === false);

/** Whether it is too early to lift out: whoever does so with the gate still far makes a new swing of it. */
export const isEarly = ({ gateIn }: Readonly<Lap>): boolean =>
  gateIn === null || gateIn > TUNING.lift;

/** Whether the ship swings so little that there is nothing left to steady. */
export const isSteady = ({ swing }: Readonly<Lap>): boolean => swing <= TUNING.swings;

/** Whether a way out over the rim comes so low over the whirlpool that the gas there brakes the ship. */
export function isSkimming(s: Flight, places: readonly PathPoint[]): boolean {
  const w = s.leg.whirlpool!;
  let lost = 0;
  for (let i = 1; i < places.length; i++) {
    const [p, q] = [places[i - 1]!, places[i]!];
    const seconds = q.seconds - p.seconds;
    if (seconds <= 0) continue;
    const speed = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) / seconds;
    lost += slowedBy(densityAt(w, spotIn(w, q)), speed) * seconds;
  }
  return lost > TUNING.skims;
}

/** When the way points at the gate, seen from over the plane. */
function gateAhead(s: Flight, places: readonly PathPoint[]): number | null {
  const { destination: gate, whirlpool } = s.leg;
  const [nx, ny, nz] = whirlpool!.normal;
  const flat = (x: number, y: number, z: number): [number, number, number] => {
    const up = x * nx + y * ny + z * nz;
    return [x - up * nx, y - up * ny, z - up * nz];
  };
  let best: { seconds: number; cos: number } | null = null;
  for (let i = 1; i < places.length; i++) {
    const [p, q] = [places[i - 1]!, places[i]!];
    const way = flat(q.x - p.x, q.y - p.y, q.z - p.z);
    const to = flat(gate.x - q.x, gate.y - q.y, gate.z - q.z);
    const cos =
      (way[0] * to[0] + way[1] * to[1] + way[2] * to[2]) / (Math.hypot(...way) * Math.hypot(...to));
    if (cos > TUNING.ahead && cos > (best?.cos ?? 0)) best = { seconds: q.seconds, cos };
    // The first time that it does is this lap.
    else if (best && cos < TUNING.ahead) break;
  }
  return best && best.seconds;
}

/** Flies on with a lift that begins at one moment or another, and lets go as the gate comes ahead. */
function canClear(s: Flight, gateIn: number, climb: Climb): boolean {
  const w = s.leg.whirlpool!;
  const side = spotIn(w, s.leg.destination).high < 0 ? -1 : 1;
  return TUNING.lifts.some((lift) => {
    const hands = (t: number): Partial<momentum.FlightInput> => ({
      ...{ thrust: true, sling: t < gateIn },
      ...(t >= gateIn - lift && t < gateIn ? climb : {}),
    });
    const way: PathPoint[] = [];
    let isOut = false;
    for (const p of flyAhead(s, gateIn + TUNING.out, hands)) {
      if (p.isGas || p.isHit) return false;
      const { high, wide } = spotIn(w, p);
      if (!isOut && wide > w.rim && side * high <= 0) return false;
      isOut ||= wide > w.rim;
      way.push(p);
      if (wide > TUNING.far * w.rim) break;
    }
    return isOut && !isSkimming(s, way);
  });
}
