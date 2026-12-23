import { SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, lerp, sin, TAU } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import type { FlightGate, FlightLeg, FlightOrb, FlightRock } from './types';

type Rng = ReturnType<typeof makeRng>;
type Range = readonly [number, number];
interface Point {
  x: number;
  y: number;
  z: number;
}

const TUNING = {
  length: 6000,
  /** Speed gates: how far along (share of the leg), how far off the axis, and their radius. */
  gatesAt: [0.27, 0.52, 0.77],
  gateJitter: 0.02,
  gateOut: [170, 330] as Range,
  gateRadius: 60,
  /** Each gate lies at least this far round the axis from the one before, so that every one needs a push. */
  gateTurn: [1.6, 3.2] as Range,
  destinationOut: [80, 200] as Range,
  destinationRadius: 130,

  /** Speed the drifting rocks are timed for. A ship flies the leg at 100 to 150 cu/s. */
  shipSpeed: 138,
  drift: [12, 38] as Range,
  driftShare: 0.5,
  /** Rocks that lie right across a line somebody will fly: how many per line, how big, and how far off it. */
  blockers: 2,
  blockerRadius: [34, 58] as Range,
  blockerOff: 16,
  blockerSpread: 0.12,
  /** Loose rocks around the route, thicker toward its middle. */
  loose: 170,
  looseRadius: [16, 58] as Range,
  looseOut: 460,
  /** Nothing solid this soon after the start, nor this close before the end. */
  clearStart: 520,
  clearEnd: 260,
  /** Room left round gates and orbs, cu from the surface of a rock. */
  room: 26,

  /** Small orbs lead round the blocker on the way to each gate. */
  orbsPerLine: 5,
  orbSpacing: 55,
  /** The big orb of each stretch lies off the route, with rocks around it. */
  bigOrbOut: [130, 210] as Range,
  guards: 4,
  guardRadius: [20, 34] as Range,
  guardGap: [22, 40] as Range,
};

const NAMES = ['Vega Vista', 'Port Cinder', 'Halfway Halo', 'Tin Lantern', 'Old Meridian'];

/** One leg for the prototype. The same seed always gives the same leg. */
export function makeLeg(seed: number): FlightLeg {
  const rng = makeRng(derive(seed, 'momentum-leg'));
  const { length } = TUNING;
  const start: Point = { x: 0, y: 0, z: 0 };

  let turn = rng.range(0, TAU);
  const gates: FlightGate[] = TUNING.gatesAt.map((share) => {
    turn += rng.range(...TUNING.gateTurn) * (rng.chance(0.5) ? 1 : -1);
    const out = rng.range(...TUNING.gateOut);
    const z = length * (share + rng.range(-1, 1) * TUNING.gateJitter);
    return { x: out * cos(turn), y: out * sin(turn), z, radius: TUNING.gateRadius };
  });
  turn += rng.range(...TUNING.gateTurn);
  const out = rng.range(...TUNING.destinationOut);
  const destination = {
    x: out * cos(turn),
    y: out * sin(turn),
    z: length,
    radius: TUNING.destinationRadius,
    name: rng.pick(NAMES),
  };

  const route: Point[] = [start, ...gates, destination];
  const rocks: FlightRock[] = [];
  const orbs: FlightOrb[] = [];

  for (let i = 1; i < route.length; i++) {
    const from = route[i - 1]!;
    const to = route[i]!;
    // The way to the gate is blocked, and orbs lead round the rock.
    const at = lineAt(from, to, i === 1 ? 0.62 : rng.range(0.45, 0.6));
    const radius = rng.range(...TUNING.blockerRadius);
    rocks.push(still(at, radius));
    orbs.push(...lineRound(rng, from, to, at, radius));
    // A full tank for whoever dares to leave the route.
    const big = beside(rng, lineAt(from, to, rng.range(0.7, 0.85)), rng.range(...TUNING.bigOrbOut));
    orbs.push({ ...big, big: true });
    guard(rng, big, rocks);
  }
  // So is the way straight ahead, and the way straight to the destination.
  const ahead: Point = { x: 0, y: 0, z: length };
  for (const to of [ahead, destination]) {
    for (let i = 0; i < TUNING.blockers; i++) {
      const share = (i + 1) / (TUNING.blockers + 1) + rng.range(-1, 1) * TUNING.blockerSpread;
      const at = lineAt(start, to, share);
      at.x += rng.range(-1, 1) * TUNING.blockerOff;
      at.y += rng.range(-1, 1) * TUNING.blockerOff;
      place(rng, at, rng.range(...TUNING.blockerRadius), rocks, gates, orbs);
    }
  }
  for (let i = 0; i < TUNING.loose; i++) {
    const z = rng.range(TUNING.clearStart, length - TUNING.clearEnd);
    const centre = pointOn(route, z);
    const at = beside(rng, centre, TUNING.looseOut * rng.float());
    place(rng, at, rng.range(...TUNING.looseRadius), rocks, gates, orbs);
  }
  rocks.sort((a, b) => a.z - b.z);
  return { seed, length, rocks, orbs, gates, destination };
}

function lineAt(a: Point, b: Point, share: number): Point {
  return { x: lerp(a.x, b.x, share), y: lerp(a.y, b.y, share), z: lerp(a.z, b.z, share) };
}

function pointOn(route: Point[], z: number): Point {
  const i = Math.max(
    1,
    route.findIndex((p) => p.z >= z),
  );
  const a = route[i - 1]!;
  const b = route[i]!;
  return lineAt(a, b, (z - a.z) / (b.z - a.z));
}

function beside(rng: Rng, { x, y, z }: Point, distance: number): Point {
  const turn = rng.range(0, TAU);
  return { x: x + distance * cos(turn), y: y + distance * sin(turn), z };
}

function still({ x, y, z }: Point, radius: number): FlightRock {
  return { x, y, z, radius, vx: 0, vy: 0, vz: 0 };
}

/** Adds a rock unless it would sit in a gate or on an orb. Half of them drift, and are there on time. */
function place(
  rng: Rng,
  at: Point,
  radius: number,
  rocks: FlightRock[],
  gates: FlightGate[],
  orbs: FlightOrb[],
): void {
  const drifts = rng.chance(TUNING.driftShare);
  const speed = rng.range(...TUNING.drift);
  const turn = rng.range(0, TAU);
  const room = radius + SHIP_RADIUS_CU + TUNING.room;
  if (at.z < TUNING.clearStart || at.z > TUNING.length - TUNING.clearEnd) return;
  if (gates.some((g) => isWithin(at, g, room + g.radius))) return;
  if (orbs.some((o) => isWithin(at, o, room))) return;
  const vx = drifts ? speed * cos(turn) : 0;
  const vy = drifts ? speed * sin(turn) : 0;
  const t = at.z / TUNING.shipSpeed;
  rocks.push({ x: at.x - vx * t, y: at.y - vy * t, z: at.z, radius, vx, vy, vz: 0 });
}

function isWithin(a: Point, b: Point, distance: number): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz < distance * distance;
}

/** Small orbs in a bow that leaves the straight line, clears the rock and comes back. */
function lineRound(rng: Rng, from: Point, to: Point, rock: Point, radius: number): FlightOrb[] {
  const turn = rng.range(0, TAU);
  const { orbsPerLine, orbSpacing } = TUNING;
  const clear = radius + SHIP_RADIUS_CU + TUNING.room;
  const half = (orbsPerLine - 1) / 2;
  return Array.from({ length: orbsPerLine }, (_, i) => {
    const z = rock.z + (i - half) * orbSpacing;
    const line = lineAt(from, to, (z - from.z) / (to.z - from.z));
    const bow = clear * (1 - 0.12 * (i - half) * (i - half));
    return { x: line.x + bow * cos(turn), y: line.y + bow * sin(turn), z, big: false };
  });
}

/** Rocks round a big orb, with ways in between them. */
function guard(rng: Rng, orb: Point, rocks: FlightRock[]): void {
  const first = rng.range(0, TAU);
  for (let i = 0; i < TUNING.guards; i++) {
    const turn = first + (TAU * i) / TUNING.guards;
    const radius = rng.range(...TUNING.guardRadius);
    const out = radius + SHIP_RADIUS_CU + rng.range(...TUNING.guardGap);
    const z = orb.z + rng.range(-1, 1) * radius;
    rocks.push(still({ x: orb.x + out * cos(turn), y: orb.y + out * sin(turn), z }, radius));
  }
}
