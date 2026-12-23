import type { Rng } from '@/contracts/core-api';
import type { LegDestination } from '@/contracts/cruise';
import { cos, sin, TAU, tan } from '@/core/dmath';
import { makeRng } from '@/core/prng';
import { fxStraight } from './fixtures';
import { distanceToLane } from './lane';
import type { Gap, Hazard, Landmark, Leg } from './leg';

/** Random obstacle courses for tests only: open space with 3 to 5 landmarks, about 40 hazards, a third drifting. */
export interface FieldRules {
  landmarks: [number, number];
  rocksPerField: [number, number];
  /** Rocks per field that are put on the straight way to a destination, half of them flying into it. */
  rocksOnRoute: number;
  rockRadius: [number, number];
  driftShare: number;
  driftSpeed: number;
}

export const FIELD_RULES: FieldRules = {
  landmarks: [3, 5],
  rocksPerField: [7, 12],
  rocksOnRoute: 5,
  rockRadius: [10, 40],
  driftShare: 0.35,
  driftSpeed: 40,
};

const TUNING = {
  bearing: 0.38,
  height: 200,
  ringPlanes: [0.78, 0.88, 0.96],
  ringSwing: 30,
  ringRadius: 50,
  lastRingRadius: 35,
  fieldRadius: [280, 520] as const,
  gapRadius: 90,
  zones: [1100, 4100] as const,
  offRoute: 260,
  routeWidth: 45,
  /** Rocks that fly into the way are timed for a ship at this speed, give or take a share. */
  shipSpeed: 260,
  shipSpeedSpread: 0.25,
  rogueRadius: [50, 120] as const,
  prizeOffLane: [20, 120] as const,
  prizeRoom: 25,
};

export function randomField(seed: number, rules: FieldRules = FIELD_RULES): Leg {
  const rng = makeRng(seed);
  const { length } = fxStraight;
  const destinations = [-1, 0, 1].map((side, i): LegDestination => {
    const bearing = side * TUNING.bearing * rng.range(0.5, 1);
    const x = length * tan(bearing);
    const y = rng.range(-TUNING.height, TUNING.height);
    const rings = TUNING.ringPlanes.flatMap((f) => {
      const turn = rng.range(0, TAU);
      const swing = rng.range(0, TUNING.ringSwing);
      return [x * f + swing * cos(turn), y * f + swing * sin(turn), length * f];
    });
    return { nodeId: i + 1, x, y, captureRadius: 220, rings };
  });

  const landmarks: Landmark[] = [];
  const hazards: Hazard[] = [];
  const count = rng.int(...rules.landmarks);
  const [from, to] = TUNING.zones;
  for (let i = 0; i < count; i++) {
    // On or beside the route to one of the destinations.
    const target = rng.pick(destinations);
    const z = from + ((i + rng.float()) * (to - from)) / count;
    const x = (target.x * z) / length + rng.range(-TUNING.offRoute, TUNING.offRoute);
    const y = (target.y * z) / length + rng.range(-TUNING.offRoute, TUNING.offRoute);
    const radius = rng.range(...TUNING.fieldRadius);
    const kind = rng.pick(['asteroids', 'asteroids', 'rogue', 'nebula'] as const);
    const gap = randomGap(rng, x, y, z, radius);
    landmarks.push({ kind, x, y, z, radius, gap });
    fillField(rng, rules, landmarks[i]!, hazards);
    blockRoute(rng, rules, target, landmarks[i]!, hazards);
  }
  // Neighbouring fields may overlap, so drop whatever stands in someone else's gap.
  const isFree = ({ x, y, z, radius, vx }: Hazard) =>
    vx !== undefined ||
    landmarks.every((l) => distanceToLane(l.gap, x, y, z) >= l.gap.radius + radius);
  return {
    ...fxStraight,
    seed,
    ringRadius: TUNING.ringRadius,
    lastRingRadius: TUNING.lastRingRadius,
    destinations,
    landmarks,
    hazards: hazards.filter((h) => h.kind === 'dust' || isFree(h)),
  };
}

/** Puts one exotic matter pickup beside the gap of a landmark, among its rocks but not inside one. */
export function withPrize(leg: Leg): Leg {
  const rng = makeRng(leg.seed);
  const { landmarks = [], hazards } = leg;
  for (let tries = 0; tries < 200; tries++) {
    const { gap } = rng.pick(landmarks);
    const turn = rng.range(0, TAU);
    const out = gap.radius + rng.range(...TUNING.prizeOffLane);
    const x = (gap.ax + gap.bx) / 2 + out * cos(turn);
    const y = (gap.ay + gap.by) / 2 + out * sin(turn);
    const z = (gap.az + gap.bz) / 2;
    const isClear = hazards.every((h) => {
      const dx = h.x - x;
      const dy = h.y - y;
      const dz = h.z - z;
      const room = h.radius + TUNING.prizeRoom;
      return dx * dx + dy * dy + dz * dz > room * room;
    });
    if (isClear) return { ...leg, pickups: [{ id: 0, kind: 'exotic', amount: 1, x, y, z }] };
  }
  throw new Error(`no room for a prize in field ${leg.seed}`);
}

function randomGap(rng: Rng, x: number, y: number, z: number, radius: number): Gap {
  const off = radius * 0.4;
  const ax = x + rng.range(-off, off);
  const ay = y + rng.range(-off, off);
  return {
    ax,
    ay,
    az: z - radius * 0.9,
    bx: ax + rng.range(-off, off),
    by: ay + rng.range(-off, off),
    bz: z + radius * 0.9,
    radius: TUNING.gapRadius,
  };
}

/** Puts rocks where a pilot who just flies straight at the destination will meet them. */
function blockRoute(
  rng: Rng,
  rules: FieldRules,
  target: LegDestination,
  place: Landmark,
  hazards: Hazard[],
): void {
  for (let i = 0; i < rules.rocksOnRoute; i++) {
    const radius = rng.range(...rules.rockRadius);
    const z = place.z + rng.range(-0.8, 0.8) * place.radius;
    const off = () => rng.range(-TUNING.routeWidth, TUNING.routeWidth);
    const x = (target.x * z) / fxStraight.length + off();
    const y = (target.y * z) / fxStraight.length + off();
    const rock: Hazard = { kind: 'debris', x, y, z, radius, damage: 1 };
    if (i % 2 === 1 && rules.driftSpeed > 0) {
      const spread = rng.range(1 - TUNING.shipSpeedSpread, 1 + TUNING.shipSpeedSpread);
      const meeting = z / (TUNING.shipSpeed * spread);
      const vx = rng.range(-1, 1) * rules.driftSpeed;
      const vy = rng.range(-1, 1) * rules.driftSpeed;
      hazards.push({ ...rock, x: x - vx * meeting, y: y - vy * meeting, vx, vy, vz: 0 });
    } else if (distanceToLane(place.gap, x, y, z) >= place.gap.radius + radius) {
      hazards.push(rock);
    }
  }
}

function fillField(rng: Rng, rules: FieldRules, place: Landmark, hazards: Hazard[]): void {
  const { gap } = place;
  const isClear = (x: number, y: number, z: number, radius: number) =>
    distanceToLane(gap, x, y, z) >= gap.radius + radius;
  const spot = () => {
    const turn = rng.range(0, TAU);
    const out = place.radius * Math.sqrt(rng.float());
    const depth = rng.range(-0.8, 0.8) * place.radius;
    return { x: place.x + out * cos(turn), y: place.y + out * sin(turn), z: place.z + depth };
  };
  if (place.kind === 'rogue') {
    const radius = rng.range(...TUNING.rogueRadius);
    for (let tries = 0; tries < 50; tries++) {
      const at = spot();
      if (!isClear(at.x, at.y, at.z, radius)) continue;
      const flybyRadius = radius + 80;
      hazards.push({
        kind: 'rogue',
        body: 'planet',
        ...at,
        radius,
        damage: 1,
        flybyRadius,
        flybyDw: 0.08,
      });
      break;
    }
  }
  if (place.kind === 'nebula') {
    hazards.push({ kind: 'dust', ...spot(), radius: place.radius * 0.6, heatRate: 0.25 });
  }
  const rocks = rng.int(...rules.rocksPerField);
  for (let i = 0; i < rocks; i++) {
    const radius = rng.range(...rules.rockRadius);
    const at = spot();
    if (rng.chance(rules.driftShare)) {
      const v = () => rng.range(-1, 1) * rules.driftSpeed;
      hazards.push({ kind: 'debris', ...at, radius, damage: 1, vx: v(), vy: v(), vz: v() / 2 });
    } else if (isClear(at.x, at.y, at.z, radius)) {
      hazards.push({ kind: 'debris', ...at, radius, damage: 1 });
    }
  }
}
