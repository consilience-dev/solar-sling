import type { momentum } from '@/sim';
import type { TrackOptions } from './options';

/** In cu from where the ship enters. The way goes ahead (+z), turns a quarter to the right, and ends along +x. */
const TUNING = {
  /** Height of ring 2 and of everything after it. */
  low: -30,
  first: { z: 400, radius: 70 },
  second: { z: 1700, radius: 60 },
  /** The long slab under the way from ring 1 to ring 2. The ship's field, 30 cu deep, does not reach it from there. */
  slab: { y: -95, from: 650, length: 550, width: 300 },
  /** The hollow wall on the outside of the turn. It begins so far to the left of ring 2. */
  hollow: { from: 2100, left: 70, radius: 300, width: 200 },
  /** A flat piece of wall that runs into the hollow, to land on before the bend begins. */
  runUp: { length: 370 },
  /** Past the end of the wall, and nearer than the wall to the inside of the turn. */
  third: { after: 180, inside: 40, radius: 60, right: 0.8, ahead: 0.6 },
  /** A slab over the way to the gate that looks down, to be glided rolled over. */
  roof: { above: 95, after: 150, length: 600, width: 260 },
  /** So far past ring 3. */
  gate: { after: 900, radius: 90 },
  /** The careful pilot takes 21.9 s; this is a quarter more, s. */
  par: 27,
  /** The engine pilot's time on a ship with a keel, and a quarter more, s. */
  parWithKeel: 13.5,
  /** Room round everything before the current carries a ship back in, cu. */
  room: 600,
};

type Ring = momentum.FlightGate & Required<Pick<momentum.FlightGate, 'normal'>>;

export interface GlideMap extends momentum.FlightLeg {
  id: string;
  /** Goes up with any change to the track. */
  version: number;
  gates: Ring[];
  destination: Ring & { name: string };
  bounds: momentum.FlightBounds;
  /** The slab, the run-up, the hollow and the roof, in this order. */
  surfaces: momentum.FlightSurface[];
  par: number;
  /** Length of the straight ways through all rings, cu. */
  lineLength: number;
}

/** A small fixed map to try gliding on. Every ring can be taken without going near a surface. */
export function makeGlideMap({ hasKeel = false }: TrackOptions = {}): GlideMap {
  const { low, first, second, slab, hollow, runUp, third, roof, gate, room } = TUNING;
  // The wall bends round an upright axis on the inside of the turn.
  const axis = { x: hollow.radius - hollow.left, z: hollow.from };
  const half = Math.SQRT1_2;
  const last = {
    x: axis.x + third.after,
    y: low,
    z: axis.z + hollow.radius - third.inside,
  };
  const gates: Ring[] = [
    { x: 0, y: 0, z: first.z, radius: first.radius, normal: [0, 0, 1] },
    { x: 0, y: low, z: second.z, radius: second.radius, normal: [0, 0, 1] },
    // Turned toward the straight way from ring 2, so that nobody has to come round along the wall to see it.
    { ...last, radius: third.radius, normal: [third.right, 0, third.ahead] },
  ];
  const destination: Ring & { name: string } = {
    ...last,
    x: last.x + gate.after,
    radius: gate.radius,
    normal: [1, 0, 0],
    name: 'The Slipway',
  };
  const surfaces: momentum.FlightSurface[] = [
    {
      x: 0,
      y: slab.y,
      z: slab.from + slab.length / 2,
      normal: [0, 1, 0],
      along: [0, 0, 1],
      length: slab.length,
      width: slab.width,
    },
    {
      x: axis.x - hollow.radius,
      y: low,
      z: axis.z - runUp.length / 2,
      normal: [1, 0, 0],
      along: [0, 0, 1],
      length: runUp.length,
      width: hollow.width,
    },
    {
      // Halfway round the quarter: from the axis out to the left and ahead.
      x: axis.x - hollow.radius * half,
      y: low,
      z: axis.z + hollow.radius * half,
      normal: [half, 0, -half],
      along: [half, 0, half],
      length: (hollow.radius * Math.PI) / 2,
      width: hollow.width,
      bend: -hollow.radius,
    },
    {
      x: last.x + roof.after + roof.length / 2,
      y: last.y + roof.above,
      z: last.z,
      normal: [0, -1, 0],
      along: [1, 0, 0],
      length: roof.length,
      width: roof.width,
    },
  ];
  const stops = [{ x: 0, y: 0, z: 0 }, ...gates, destination];
  const span = (side: 'x' | 'y' | 'z'): [number, number] => {
    const all = [...stops, ...surfaces].map((p) => p[side]);
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  return {
    id: 'glide',
    version: 1,
    seed: 0,
    length: Math.max(...stops.map((p) => p.z)),
    lineLength: stops.slice(1).reduce((sum, { x, y, z }, i) => {
      const from = stops[i]!;
      const [dx, dy, dz] = [x - from.x, y - from.y, z - from.z];
      return sum + Math.sqrt(dx * dx + dy * dy + dz * dz);
    }, 0),
    par: hasKeel ? TUNING.parWithKeel : TUNING.par,
    bounds: { x: span('x'), y: span('y'), z: span('z') },
    gates,
    destination,
    rocks: [],
    wisps: [],
    orbs: [],
    surfaces,
  };
}
