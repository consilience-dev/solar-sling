import { atan2, cos, PI, sin } from '@/core/dmath';
import { map, momentum } from '@/sim';
import { across, beside, cross, dot, length, minus, plus, times, unit, type Vec } from './maths';

/** An open map: a start, a star to charge at, and a gate that is shut until the ship is charged. */
export interface Track extends momentum.FlightLeg {
  id: string;
  version: number;
  /** The way that the ship's computer draws, from the start to the gate. */
  guide?: momentum.FlightPickup[];
  /** Where a ship may come out of a crossing, if the pilot can choose. */
  arrival?: Arrival;
}

/** A flat disc before the star. The computer's own place on it, in shares of its radius, is where the map begins. */
export interface Arrival {
  radius: number;
  /** Nearer to the middle than this nobody may arrive. Without it the whole disc is free. */
  least?: number;
  /** The sides that are free, from and to, in degrees up from the right as the pilot sees it. Without it all are. */
  sides?: readonly (readonly [from: number, to: number])[];
  /** The way the ship flies in, and its roof: unit vectors, square to each other. */
  course: Vec;
  up: Vec;
  own: { right: number; up: number };
}

/** A place on the disc, in shares of its radius: right of the star and above it. */
export type Mark = readonly [right: number, up: number];

/** The same map with another ring to arrive on, from `least` to `radius` cu. The computer's own place stays where it is. */
export function withRing(arrival: Arrival, least: number, radius: number): Arrival {
  const share = arrival.radius / radius;
  const { right, up } = arrival.own;
  return { ...arrival, least, radius, own: { right: right * share, up: up * share } };
}

/** The nearest place to a mark at which a ship may arrive. */
export function onRing({ radius, least = 0, sides }: Arrival, wanted: Mark): Mark {
  const [right, up] = sides ? onSide(sides, wanted) : wanted;
  const far = Math.sqrt(right * right + up * up);
  if (far === 0) return [least / radius, 0];
  const scale = Math.min(1, Math.max(far, least / radius)) / far;
  return [right * scale, up * scale];
}

/** The same mark, turned to the nearest side that is free. */
function onSide(sides: NonNullable<Arrival['sides']>, [right, up]: Mark): Mark {
  const side = (atan2(up, right) * 180) / PI;
  /** From one side to another, the short way, in degrees. */
  const turn = (from: number, to: number): number =>
    ((((to - from + 180) % 360) + 360) % 360) - 180;
  if (sides.length === 0 || sides.some(([a, b]) => (((side - a) % 360) + 360) % 360 <= b - a))
    return [right, up];
  const nearest = sides
    .flat()
    .reduce((best, end) => (Math.abs(turn(side, end)) < Math.abs(turn(side, best)) ? end : best));
  const far = Math.sqrt(right * right + up * up);
  return [far * cos((nearest * PI) / 180), far * sin((nearest * PI) / 180)];
}

/** So far from the computer's own place does a ship arrive that was sent to a mark, cu. Without a mark it is there. */
export function shifted({ track: { arrival } }: Place, mark: Mark | null): Vec {
  if (!arrival || !mark) return [0, 0, 0];
  const { radius, course, up, own } = arrival;
  const right = times(cross(up, course), (mark[0] - own.right) * radius);
  return plus(right, up, (mark[1] - own.up) * radius);
}

/** The chosen ship: it keeps its drift, has the sling and no keel. */
export const SHIP: Readonly<momentum.FlightTuning> = {
  ...momentum.FLIGHT_TUNING,
  keelBite: 0,
  startFuel: 100,
};

/** The same without the three boosts that it starts with. */
export const WITHOUT_BOOSTS: Readonly<momentum.FlightTuning> = { ...SHIP, startCharges: 0 };

/** The stream's speed counts for nothing here, but a flight has one. */
export const ENTRY_W = 0.8;

/** A star to turn round, which may move. Places by it are seen from its middle, cu. */
export interface Star {
  /** For a sentence: empty where there is only one. */
  name: string;
  radius: number;
  /** So far from its middle does its bright light reach, cu. */
  bright: number;
  /** Where its middle is at a time of the flight. */
  at: (seconds: number) => Vec;
  /** More balls that fill the shape of a star that is no ball. */
  parts: { radius: number; at: (seconds: number) => Vec }[];
  /** The same when a ship comes past. */
  middle: Vec;
  /** From there to the start and to the gate. */
  start: Vec;
  gate: Vec;
  /** Unit vectors: from the start to the gate, square to it up, and square to both toward the inside of the bend. */
  on: Vec;
  up: Vec;
  inside: Vec;
}

/** A track as the pilots need it. */
export interface Place {
  track: Track;
  /** The ship that is flown. */
  ship: Readonly<momentum.FlightTuning>;
  /** Those that shine, and which of them the gate asks for. */
  stars: Star[];
  charging: number;
  /** The gate's middle on the map. */
  gate: Vec;
  /** Whether a way over the stars has a mirror image under them. */
  hasMirror: boolean;
}

const TUNING = {
  /** Stars that move are looked at where they are so many seconds into the flight. */
  meets: 5,
  /** A star that is one of several is bright where it gives this share of the gate's mark a second, as the Lighthouse's is. */
  bright: 0.53,
  /** Stars lie in one plane when they are nearer to it than this share of their radius. */
  flat: 0.2,
};

export function placeOf(track: Track, ship: Place['ship'] = SHIP): Place {
  const target = track.gates.find((g) => g.light);
  if (!target || !track.destination.isShut)
    throw new Error(
      `${track.id} is no open map: it needs a star with light and a gate that is shut`,
    );
  const { x, y, z } = track.destination;
  const gate: Vec = [x, y, z];
  const lamps = track.lamps ?? [];
  const seen =
    lamps.length > 0
      ? lamps.map((lamp) => ({
          radius: track.rocks[lamp.rock ?? -1]?.radius ?? 0,
          bright: lamp.light.at * Math.sqrt(lamp.light.rate / TUNING.bright),
          at: (seconds: number): Vec => map.placeAt(lamp, seconds, [0, 0, 0]),
          parts: partsOf(track, lamp.rock),
        }))
      : [
          {
            radius: target.radius,
            bright: target.light!.at,
            at: (): Vec => [target.x, target.y, target.z],
            parts: [],
          },
        ];
  const largest = Math.max(...seen.map((s) => s.radius));
  const stars = seen.map((star): Star => {
    const isLargest = star.radius === largest;
    const name = seen.length === 1 ? '' : isLargest ? 'the large star' : 'the small star';
    return { ...star, name, ...viewFrom(star, gate) };
  });
  const { lamp = 0 } = target as typeof target & { lamp?: number };
  return { track, ship, stars, charging: lamp, gate, hasMirror: isFlat(track, stars) };
}

/** The rocks that say that they are a part of this one. */
function partsOf({ rocks }: Track, whole: number | undefined): Star['parts'] {
  return rocks
    .filter((rock: (typeof rocks)[number] & { of?: number }) => {
      return rock.of !== undefined && rock.of === whole;
    })
    .map((rock) => ({ radius: rock.radius, at: (t) => map.rockAt(rock, t, [0, 0, 0]) }));
}

/** From the nearest part of a star's surface, cu. */
export function above(
  star: Star,
  ship: Readonly<{ x: number; y: number; z: number; t: number }>,
): number {
  let least = length(fromStar(star, ship)) - star.radius;
  for (const { radius, at } of star.parts)
    least = Math.min(least, length(minus([ship.x, ship.y, ship.z], at(ship.t))) - radius);
  return least;
}

function viewFrom(
  { at, radius }: Pick<Star, 'at' | 'radius'>,
  goal: Vec,
): Pick<Star, 'middle' | 'start' | 'gate' | 'on' | 'up' | 'inside'> {
  const middle = at(TUNING.meets);
  const start = times(middle, -1);
  const gate = minus(goal, middle);
  const on = unit(minus(gate, start));
  // The point of the straight way from start to gate that is nearest to the star.
  const straight = across(start, on);
  const inside = length(straight) > radius / 2 ? unit(straight) : beside(on, [1, 0, 0]);
  const over = cross(on, inside);
  return { middle, start, gate, on, up: over[1] < 0 ? times(over, -1) : over, inside };
}

/** With one star there is always a plane through the way in, the star and the gate. With more it has to hold them all. */
function isFlat({ arrival, destination }: Track, [first, ...others]: Star[]): boolean {
  if (!first || others.length === 0) return true;
  const away = others.map((o) => minus(o.middle, first.middle));
  const normal = unit(cross(arrival?.course ?? first.on, away[0]!));
  return (
    Math.abs(dot(first.gate, normal)) < destination.radius &&
    away.every((v, i) => Math.abs(dot(v, normal)) < TUNING.flat * others[i]!.radius)
  );
}

/** Where something is at its own time, seen from the middle of a star. */
export const fromStar = (
  star: Star,
  { x, y, z, t }: Readonly<{ x: number; y: number; z: number; t: number }>,
): Vec => minus([x, y, z], star.at(t));

/** The light that falls on a place, as a share of the gate's mark a second. */
export function lightOn(
  { track: { lamps, gates, rocks } }: Place,
  [x, y, z]: Vec,
  t: number,
): number {
  const at = { x, y, z };
  if (lamps) return lamps.reduce((sum, lamp) => sum + map.lampAt(lamp, at, rocks, t), 0);
  return map.lightAt(gates.find((g) => g.light)!, at, rocks, t);
}
