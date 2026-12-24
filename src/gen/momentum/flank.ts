import { momentum } from '@/sim';
import type { TrackOptions } from './options';

/** In cu from where the ship enters. The way goes ahead (+z). */
const TUNING = {
  /**
   * From the planet to the way over it, as a direction seen from behind the ship. The planet lies to the right and
   * below, where its sun shines on the side that the ship flies over.
   */
  out: [-0.8, 0.6] as const,
  planet: {
    radius: 2500,
    /** Throws a ship that hits the ground clear of it, cu/s. With a throw it also stays solid after a hit. */
    shove: 100,
  },
  /**
   * How far ahead each ring stands, how high over the ground, and how far to one side of the way in, along the
   * ground. They go slantwise over the flank, so that the horizon tilts under the ship.
   */
  rings: [
    { z: 900, over: 280, side: 90, radius: 70 },
    { z: 2000, over: 60, side: 0, radius: 50 },
    { z: 3100, over: 280, side: -90, radius: 60 },
  ],
  gate: { z: 4100, over: 720, side: -170, radius: 100 },
  /** A row of wisps on the way down and one on the way up, this far from ring 2, close over the ground. */
  wisps: { count: 5, gap: 60, from: 330, over: 55 },
  /**
   * Thin air over the way through the rings, which steadies a pilot who has never flown. Its middle lies so far
   * out from the straight way that the space close over the ground stays clear, for the quick.
   */
  air: { radius: 200, off: 150, before: 200, after: 150 },
  /** The careful pilot's time and a quarter more, s. */
  par: 35,
  /** The engine pilot's time on a ship with a keel, and a quarter more, s. */
  parWithKeel: 33.5,
  /** Room round everything before the current carries a ship back in, cu. */
  room: 900,
};

type Ring = momentum.FlightGate & Required<Pick<momentum.FlightGate, 'normal'>>;
type Point = momentum.FlightPickup;

export interface FlankMap extends momentum.FlightLeg {
  id: string;
  /** Goes up with any change to the track. */
  version: number;
  gates: Ring[];
  destination: Ring & { name: string };
  bounds: momentum.FlightBounds;
  /** The planet. It has no pull that a ship would feel, but it is so big that near it, it is down. */
  landmark: Point & {
    radius: number;
    kind: 'planet';
    look: 'giant';
    isDown: true;
    rock: number;
  };
  mist: momentum.FlightMist[];
  par: number;
  /** Length of the straight ways through all rings, cu. */
  lineLength: number;
}

/** From one point to another. */
const way = (a: Point, b: Point): Point => ({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z });
const length = ({ x, y, z }: Point): number => Math.sqrt(x * x + y * y + z * z);

/** A fixed track along the side of a giant planet, lowest at the ring in its middle. */
export function makeFlankMap({ hasKeel = false }: TrackOptions = {}): FlankMap {
  const { out, planet, rings, gate, wisps, air, room } = TUNING;
  const lowest = rings[1]!;
  /** So far away from the planet, along its ground and ahead, from where the ship enters. */
  const at = (up: number, side: number, z: number): Point => {
    return { x: out[0] * up + out[1] * side, y: out[1] * up - out[0] * side, z };
  };
  const depth = planet.radius + lowest.over;
  const middle = at(-depth, 0, lowest.z);
  /** The place so high over the ground. */
  const over = (z: number, side: number, height: number): Point => {
    const far = planet.radius + height;
    const dz = z - lowest.z;
    return at(Math.sqrt(far * far - dz * dz - side * side) - depth, side, z);
  };
  const places = [...rings, gate].map((r) => over(r.z, r.side, r.over));
  const stops = [at(0, 0, 0), ...places];
  // Each ring faces halfway between the way in and the way out.
  const faced = places.map((place, i): Ring => {
    const next = places[i + 1];
    const from = way(stops[i]!, place);
    const to = next ? way(place, next) : from;
    const [a, b] = [length(from), length(to)];
    const both = { x: from.x / a + to.x / b, y: from.y / a + to.y / b, z: from.z / a + to.z / b };
    const long = length(both);
    const { radius } = [...rings, gate][i]!;
    return { ...place, radius, normal: [both.x / long, both.y / long, both.z / long] };
  });
  const [last, ...others] = faced.reverse();
  const gates = others.reverse();
  /** One row of wisps along the ground, below the straight way from ring 2 to the ring on that side of it. */
  const row = (ahead: 1 | -1): Point[] => {
    const to = rings[1 + ahead]!;
    return Array.from({ length: wisps.count }, (_, i) => {
      const far = wisps.from + i * wisps.gap;
      const side = lowest.side + ((to.side - lowest.side) * far) / Math.abs(to.z - lowest.z);
      return over(lowest.z + ahead * far, side, wisps.over);
    });
  };
  const end = places.at(-1)!;
  const lift = at(air.off, 0, 0);
  const line = [at(0, 0, -air.before), ...stops.slice(0, -1), { ...end, z: end.z + air.after }].map(
    (p) => ({ x: p.x + lift.x, y: p.y + lift.y, z: p.z }),
  );
  const span = (side: 'x' | 'y' | 'z'): [number, number] => {
    const all = stops.map((p) => p[side]);
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  return {
    id: 'flank',
    version: 1,
    seed: 0,
    length: gate.z,
    lineLength: stops.slice(1).reduce((sum, p, i) => sum + length(way(stops[i]!, p)), 0),
    par: hasKeel ? TUNING.parWithKeel : TUNING.par,
    bounds: { x: span('x'), y: span('y'), z: span('z') },
    gates,
    destination: { ...last!, name: 'The Flank' },
    rocks: [{ ...middle, radius: planet.radius, vx: 0, vy: 0, vz: 0, shove: planet.shove }],
    landmark: {
      ...middle,
      radius: planet.radius,
      kind: 'planet',
      look: 'giant',
      isDown: true,
      rock: 0,
    },
    mist: [{ ...momentum.MIST, look: 'dust', tube: { line, radius: air.radius } }],
    wisps: [...row(-1).reverse(), ...row(1)],
    orbs: [],
  };
}
