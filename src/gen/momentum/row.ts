import { cos, PI, sin } from '@/core/dmath';
import type { momentum } from '@/sim';

const TUNING = {
  /** Pickups in the row, and the room between two of them, cu: about that of a ring map. */
  count: 5,
  spacing: 100,
  /** The gate stands on the line of the row, so far past its last pickup. */
  gate: { after: 300, radius: 60 },
  /** Room round everything before the current carries a ship back in, cu. */
  room: 600,
  /** The speed that ships enter with: par is the straight way at this speed and a quarter more, cu/s. */
  entry: 160,
  parShare: 1.25,
};

/** From how far beside the row a ship comes, cu, and at what angle it crosses it, degrees. */
export interface RowOptions {
  aside: number;
  degrees: number;
}

export interface RowMap extends momentum.FlightLeg {
  id: string;
  /** Goes up with any change to the track. */
  version: number;
  bounds: momentum.FlightBounds;
  par: number;
  /** From the start to the first pickup and along the row to the gate, cu. */
  lineLength: number;
}

/** The two that were asked for: a slanting row close by, and one square to the way in. */
export const ROWS = {
  slant: { aside: 150, degrees: 60 },
  square: { aside: 300, degrees: 90 },
} satisfies Record<string, RowOptions>;

/**
 * A straight row of fuel and nothing else, to be met from the side. A ship that only coasts takes the first pickup
 * and crosses the row there: it takes the others only if it turns its drift.
 */
export function makeRow({ aside, degrees }: RowOptions = ROWS.slant): RowMap {
  const { count, spacing, gate, room, entry, parShare } = TUNING;
  const angle = (degrees * PI) / 180;
  const [x, z] = [sin(angle), cos(angle)];
  const start = aside / x;
  const onRow = (far: number) => ({ x: x * far, y: 0, z: start + z * far });
  const end = onRow((count - 1) * spacing + gate.after);
  const lineLength = start + (count - 1) * spacing + gate.after;
  return {
    id: `row-${aside}-${degrees}`,
    version: 1,
    seed: 0,
    length: lineLength,
    rocks: [],
    wisps: Array.from({ length: count }, (_, i) => onRow(i * spacing)),
    orbs: [],
    gates: [],
    destination: { ...end, radius: gate.radius, normal: [x, 0, z], name: 'The end of the row' },
    bounds: {
      x: [-room, end.x + room],
      y: [-room, room],
      z: [-room, Math.max(start, end.z) + room],
    },
    lineLength,
    par: (parShare * lineLength) / entry,
  };
}
