import { C_CU, SHIP_RADIUS_CU } from '@/contracts/units';
import { clamp, cos, exp, lerp, sin, tanh } from '@/core/dmath';
import type {
  Dir,
  FlightEvent,
  FlightInput,
  FlightLeg,
  FlightOutcome,
  FlightState,
  FlightTuning,
} from './types';

/** The numbers of FB3 section 4, with the shape of Rocket League's turning. */
export const FLIGHT_TUNING: Readonly<FlightTuning> = {
  thrustSide: 300,
  thrustW: 0.08,
  burnRate: 33,
  refillRate: 0,
  refillTo: 33,
  turnRate: 5.5,
  pitchTorque: 12.15,
  yawTorque: 8.92,
  rollTorque: 36.08,
  pitchDamping: 8,
  yawDamping: 8,
  rollDamping: 12,
  turnScale: 1,
  stabiliser: 0,
  dodgeSpeed: 70,
  dodgeSeconds: 4,
  hitW: 0.2,
  invulnSeconds: 1,
  skimMargin: 18,
  gateW: 0.08,
  smallOrb: 12,
  bigOrb: 100,
  smallOrbReach: 24,
  bigOrbReach: 34,
  softWall: 700,
};

const TUNING = {
  startBoost: 33,
  hull: 4,
  maxW: 5,
  /** The ship never falls below this share of its entry rapidity. */
  floorShare: 0.5,
  /** The pace at rest and at `maxW`. */
  slowPace: 1,
  fastPace: 2,
  /** Speed along the leg = C_CU * (floor + (1 - floor) * beta) * pace. */
  speedFloor: 0.55,
  /**
   * The current that keeps a ship on the course starts at `softWall`. Over the last stretch it narrows down
   * to the destination gate.
   */
  funnelLength: 1500,
  funnelGateShare: 0.6,
  /** It carries the ship inwards at this many cu/s per cu outside, and takes hold within 1 / grip seconds. */
  currentPull: 0.8,
  currentGrip: 2.5,
  /** A let-go ship that turns slower than this is still, rad/s. */
  stillRate: 1e-4,
  /** Shorter dodge directions than this mean "none held", which dodges up. */
  minDodge: 1e-3,
};

/** A flight in progress. The page and the view need only the `FlightState` part and `events`. */
export interface Flight extends FlightState {
  leg: FlightLeg;
  tuning: FlightTuning;
  /** What happened on the last step. */
  events: FlightEvent[];
  /** Turn rates, rad/s, in the senses of the input. */
  pitchRate: number;
  yawRate: number;
  rollRate: number;
  dodgeWasDown: boolean;
  /** 1 once a rock has given its dodge back, so that it does so only once. */
  skimmed: Uint8Array;
}

/** `tuning` is kept, not copied, so whoever owns it can change it while the ship flies. */
export function createFlight(
  leg: FlightLeg,
  entryW: number,
  tuning: FlightTuning = { ...FLIGHT_TUNING },
): Flight {
  return {
    leg,
    tuning,
    events: [],
    t: 0,
    seconds: 0,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: forwardSpeed(entryW),
    w: entryW,
    entryW,
    topW: entryW,
    nose: [0, 0, 1],
    up: [0, 1, 0],
    right: [1, 0, 0],
    pitchRate: 0,
    yawRate: 0,
    rollRate: 0,
    boost: TUNING.startBoost,
    thrusting: false,
    dodgeReady: 1,
    dodgeWasDown: false,
    hull: TUNING.hull,
    invuln: 0,
    orbTaken: new Uint8Array(leg.orbs.length),
    gateTaken: new Uint8Array(leg.gates.length),
    rockHit: new Uint8Array(leg.rocks.length),
    skimmed: new Uint8Array(leg.rocks.length),
    hits: 0,
    dodges: 0,
    flipResets: 0,
    gates: 0,
    orbs: 0,
    boostBurned: 0,
    outcome: null,
  };
}

/** Arrived unhurt, through every speed gate, and faster than it left. */
export function flightStars(s: Flight): [unhurt: boolean, gates: boolean, faster: boolean] {
  return [s.hull === TUNING.hull, s.gates === s.leg.gates.length, s.w > s.entryW];
}

/** Advances the flight by `dt` real seconds. Call it with a fixed, small step, such as 1/120. */
export function stepFlight(s: Flight, input: FlightInput, dt: number): void {
  s.events.length = 0;
  if (s.outcome !== null) return;
  s.invuln = Math.max(0, s.invuln - dt);

  turn(s, input, dt);
  thrust(s, input.boost, dt);
  dodge(s, input, dt);
  if (!s.thrusting && s.tuning.stabiliser > 0) {
    const keep = exp(-s.tuning.stabiliser * dt);
    s.vx *= keep;
    s.vy *= keep;
  }
  current(s, dt);

  s.vz = forwardSpeed(s.w);
  const left = (s.leg.length - s.z) / s.vz;
  const isLast = left <= dt;
  const moved = isLast ? left : dt;
  const px = s.x;
  const py = s.y;
  const pz = s.z;
  const before = s.t;
  s.seconds += moved;
  s.t += moved * pace(s.w);
  s.x += s.vx * moved;
  s.y += s.vy * moved;
  s.z = isLast ? s.leg.length : pz + s.vz * moved;

  touchRocks(s, px, py, pz, before);
  collectOrbs(s);
  crossGates(s, px, py, pz);
  if (s.hull <= 0) finish(s, 'wrecked', 'wreck');
  else if (isLast) {
    const { x, y, radius } = s.leg.destination;
    const isInside = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y) <= radius * radius;
    if (isInside) finish(s, 'arrived', 'arrive');
    else finish(s, 'missed', 'miss');
  }
}

function finish(s: Flight, outcome: FlightOutcome, type: FlightEvent['type']): void {
  s.outcome = outcome;
  s.events.push({ type, x: s.x, y: s.y, z: s.z });
}

/** How much faster the galaxy goes by than in the ship's own quiet time. */
export function pace(w: number): number {
  return lerp(TUNING.slowPace, TUNING.fastPace, clamp(w / TUNING.maxW, 0, 1));
}

/** Along the leg, in cu per real second. */
export function forwardSpeed(w: number): number {
  return C_CU * (TUNING.speedFloor + (1 - TUNING.speedFloor) * tanh(w)) * pace(w);
}

/**
 * Rocket League's turning: the stick is a force up to a top rate, and the ship is damped as far as the stick
 * is let go. A flick is a small turn, and holding on spins the ship.
 */
function turn(s: Flight, { pitch, yaw, roll }: FlightInput, dt: number): void {
  const t = s.tuning;
  s.pitchRate = turnRate(t, s.pitchRate, pitch, t.pitchTorque, t.pitchDamping, dt);
  s.yawRate = turnRate(t, s.yawRate, yaw, t.yawTorque, t.yawDamping, dt);
  s.rollRate = turnRate(t, s.rollRate, roll, t.rollTorque, t.rollDamping, dt);
  const { pitchRate: p, yawRate: y, rollRate: r } = s;
  const total = Math.sqrt(p * p + y * y + r * r);
  const most = t.turnRate * t.turnScale;
  if (total > most) {
    s.pitchRate *= most / total;
    s.yawRate *= most / total;
    s.rollRate *= most / total;
  }
  rotate(s.nose, s.up, s.pitchRate * dt);
  rotate(s.nose, s.right, s.yawRate * dt);
  rotate(s.up, s.right, s.rollRate * dt);
  square(s);
}

function turnRate(
  t: FlightTuning,
  rate: number,
  stick: number,
  torque: number,
  damping: number,
  dt: number,
): number {
  const held = clamp(stick, -1, 1);
  const kept = rate * exp(-damping * (1 - Math.abs(held)) * dt);
  if (held === 0) return Math.abs(kept) < TUNING.stillRate ? 0 : kept;
  return kept + held * torque * t.turnScale * dt;
}

/** Turns `a` toward `b`, and `b` away from it, both in their own plane. */
function rotate(a: Dir, b: Dir, angle: number): void {
  if (angle === 0) return;
  const c = cos(angle);
  const n = sin(angle);
  for (let i = 0; i < 3; i++) {
    const ai = a[i]!;
    const bi = b[i]!;
    a[i] = ai * c + bi * n;
    b[i] = bi * c - ai * n;
  }
}

/** Keeps the three axes exactly square, however long the flight: right = up x nose. */
function square({ nose, up, right }: Flight): void {
  unit(nose);
  const lean = up[0] * nose[0] + up[1] * nose[1] + up[2] * nose[2];
  for (let i = 0; i < 3; i++) up[i] = up[i]! - lean * nose[i]!;
  unit(up);
  right[0] = up[1] * nose[2] - up[2] * nose[1];
  right[1] = up[2] * nose[0] - up[0] * nose[2];
  right[2] = up[0] * nose[1] - up[1] * nose[0];
}

function unit(a: Dir): void {
  const inv = 1 / Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  a[0] *= inv;
  a[1] *= inv;
  a[2] *= inv;
}

/** Boost pushes along the nose: sideways into the side velocity, forwards into the rapidity. */
function thrust(s: Flight, isHeld: boolean, dt: number): void {
  const { burnRate, refillRate, refillTo, thrustSide, thrustW } = s.tuning;
  s.thrusting = isHeld && s.boost > 0;
  if (!s.thrusting) {
    // Holding the button on an empty meter must not sputter along on the refill.
    if (!isHeld && s.boost < refillTo) s.boost = Math.min(refillTo, s.boost + refillRate * dt);
    return;
  }
  const burned = Math.min(s.boost, burnRate * dt);
  s.boost -= burned;
  s.boostBurned += burned;
  s.vx += s.nose[0] * thrustSide * dt;
  s.vy += s.nose[1] * thrustSide * dt;
  addRapidity(s, s.nose[2] * thrustW * dt);
  if (s.boost === 0) s.events.push({ type: 'empty' });
}

function addRapidity(s: Flight, dw: number): void {
  s.w = Math.min(TUNING.maxW, Math.max(s.entryW * TUNING.floorShare, s.w + dw));
  s.topW = Math.max(s.topW, s.w);
}

function dodge(s: Flight, input: FlightInput, dt: number): void {
  s.dodgeReady = Math.min(1, s.dodgeReady + dt / s.tuning.dodgeSeconds);
  const isPressed = input.dodge && !s.dodgeWasDown;
  s.dodgeWasDown = input.dodge;
  if (!isPressed || s.dodgeReady < 1) return;
  let x = input.dodgeX;
  let y = input.dodgeY;
  let length = Math.sqrt(x * x + y * y);
  if (length < TUNING.minDodge) {
    x = 0;
    y = 1;
    length = 1;
  }
  x /= length;
  y /= length;
  s.vx += x * s.tuning.dodgeSpeed;
  s.vy += y * s.tuning.dodgeSpeed;
  s.dodgeReady = 0;
  s.dodges += 1;
  s.events.push({ type: 'dodge', x, y, z: 0 });
}

/** Outside its free radius the current carries the ship back in. It never slows one that is coming back. */
function current(s: Flight, dt: number): void {
  const { length, destination } = s.leg;
  const { softWall } = s.tuning;
  const { funnelLength, funnelGateShare, currentPull, currentGrip } = TUNING;
  const near = Math.max(0, 1 - (length - s.z) / funnelLength);
  const x = s.x - destination.x * near;
  const y = s.y - destination.y * near;
  const free = softWall + (destination.radius * funnelGateShare - softWall) * near;
  const out = Math.sqrt(x * x + y * y);
  if (out <= free) return;
  const outward = (s.vx * x + s.vy * y) / out;
  const change = -currentPull * (out - free) - outward;
  if (change >= 0) return;
  const push = change * (1 - exp(-currentGrip * dt));
  s.vx += (x / out) * push;
  s.vy += (y / out) * push;
}

/** Swept over the step and relative to each rock, so nothing passes through anything. */
function touchRocks(s: Flight, px: number, py: number, pz: number, before: number): void {
  const { rocks } = s.leg;
  const { skimMargin } = s.tuning;
  const passed = s.t - before;
  for (let i = 0; i < rocks.length; i++) {
    const rock = rocks[i]!;
    const reach = rock.radius + SHIP_RADIUS_CU;
    const az = pz - rock.z - rock.vz * before;
    if (az > 2 * (reach + skimMargin) || az < -2 * (reach + skimMargin)) continue;
    if (s.rockHit[i] === 1) continue;
    const ax = px - rock.x - rock.vx * before;
    const ay = py - rock.y - rock.vy * before;
    const dx = s.x - px - rock.vx * passed;
    const dy = s.y - py - rock.vy * passed;
    const dz = s.z - pz - rock.vz * passed;
    const along = -(ax * dx + ay * dy + az * dz) / (dx * dx + dy * dy + dz * dz || 1);
    const f = Math.min(1, Math.max(0, along));
    const x = ax + dx * f;
    const y = ay + dy * f;
    const z = az + dz * f;
    const gap = Math.sqrt(x * x + y * y + z * z) - reach;
    if (gap <= 0) {
      hit(s, i);
    } else if (gap <= skimMargin && along <= 1 && s.skimmed[i] === 0 && s.invuln === 0) {
      // Past its closest point, so this can no longer turn into a hit.
      s.skimmed[i] = 1;
      s.dodgeReady = 1;
      s.flipResets += 1;
      s.events.push({ type: 'flipReset', index: i, x: s.x, y: s.y, z: s.z });
    }
  }
}

/** A rock costs hull and speed. The ship keeps its side velocity: only its own thrust changes that. */
function hit(s: Flight, index: number): void {
  if (s.invuln > 0) return;
  s.rockHit[index] = 1;
  s.hull -= 1;
  s.hits += 1;
  s.invuln = s.tuning.invulnSeconds;
  addRapidity(s, -s.tuning.hitW);
  s.events.push({ type: 'hit', index, x: s.x, y: s.y, z: s.z });
}

function collectOrbs(s: Flight): void {
  const { smallOrb, bigOrb, smallOrbReach, bigOrbReach } = s.tuning;
  const { orbs } = s.leg;
  for (let i = 0; i < orbs.length; i++) {
    const { x, y, z, big } = orbs[i]!;
    const reach = big ? bigOrbReach : smallOrbReach;
    const dz = s.z - z;
    if (dz > reach || dz < -reach || s.orbTaken[i] === 1) continue;
    const dx = s.x - x;
    const dy = s.y - y;
    if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
    s.orbTaken[i] = 1;
    s.orbs += 1;
    s.boost = Math.min(100, s.boost + (big ? bigOrb : smallOrb));
    s.events.push({ type: 'orb', index: i, x, y, z });
  }
}

function crossGates(s: Flight, px: number, py: number, pz: number): void {
  s.leg.gates.forEach((gate, i) => {
    if (pz >= gate.z || s.z < gate.z) return;
    const f = (gate.z - pz) / (s.z - pz);
    const x = px + (s.x - px) * f - gate.x;
    const y = py + (s.y - py) * f - gate.y;
    if (x * x + y * y > gate.radius * gate.radius) return;
    s.gateTaken[i] = 1;
    s.gates += 1;
    addRapidity(s, s.tuning.gateW);
    s.events.push({ type: 'gate', index: i, x: gate.x, y: gate.y, z: gate.z });
  });
}
