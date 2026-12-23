import { C_CU, SHIP_RADIUS_CU } from '@/contracts/units';
import { atan2, clamp, cos, cosh, exp, hypot, lerp, PI, pow, sin, tanh } from '@/core/dmath';
import type {
  Dir,
  FlightEvent,
  FlightInput,
  FlightLeg,
  FlightOutcome,
  FlightPickup,
  FlightState,
  FlightTuning,
} from './types';

/** Starting values, from the feel spec of the prototype. The turning is Rocket League's, but stops sooner. */
export const FLIGHT_TUNING: Readonly<FlightTuning> = {
  thrustSide: 120,
  thrustW: 0.03,
  fuelBurn: 4,
  startFuel: 60,
  maxFuel: 100,
  wispFuel: 6,
  startCharges: 3,
  maxCharges: 3,
  boostSide: 150,
  boostW: 0.05,
  surge: 0.6,
  surgeSeconds: 0.8,
  turnRate: 5.5,
  pitchTorque: 12.15,
  yawTorque: 8.92,
  rollTorque: 36.08,
  pitchDamping: 8,
  yawDamping: 8,
  rollDamping: 12,
  rollDampingHeld: 0,
  turnScale: 1,
  stabiliser: 0,
  dodgeFrame: 'ship',
  dodgeKick: 70,
  dodgeCut: 150,
  dodgeMinStick: 0.3,
  dodgeDistance: 2000,
  gateReset: false,
  skimBoosts: 0,
  dodgeSafeSeconds: 0,
  moveSeconds: 0.65,
  stallDelay: 0.15,
  stallFade: 0.65,
  hitW: 0.2,
  hitShove: 50,
  invulnSeconds: 1,
  skimMargin: 15,
  skimCone: 45,
  gateW: 0.08,
  wispReach: 14,
  orbReach: 20,
  softWall: 700,
};

const TUNING = {
  hull: 4,
  maxW: 5,
  /** The ship never falls below this share of its entry rapidity. */
  floorShare: 0.5,
  /** Speed along the leg = C_CU * (floor + (1 - floor) * beta) * pace. */
  speedFloor: 0.55,
  /** Pace = scale * gamma^power, up to a top: how much faster the galaxy goes by as the ship's clock slows. */
  paceScale: 1.2,
  pacePower: 0.3,
  paceTop: 3.5,
  /** Pull back inside the soft wall, cu/s²: at the wall, and from `wallDepth` cu beyond it. */
  wallPull: [150, 300],
  wallDepth: 200,
  /** It lets go of a ship that comes back in at this speed, cu/s, so that nobody is thrown across the leg. */
  wallReturn: 60,
  /** Side drift that a full stabiliser takes away, cu/s². */
  stabiliserForce: 80,
  /** The gravity drive banks the ship by this much for show: sine and cosine of 25 degrees, eased, s. */
  leanSin: 0.4226,
  leanCos: 0.9063,
  leanSeconds: 0.1,
  /** A let-go ship that turns slower than this is still, rad/s. */
  stillRate: 1e-4,
  /** Shorter directions than this mean that none is held. */
  minHeld: 0.05,
  /** `stallFade` is per one of these, whatever the step, 1/s. */
  fadeRate: 120,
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
  /** Seconds left in which a dodge keeps the ship from harm. */
  dodgeSafe: number;
  boostWasDown: boolean;
  /** How far ahead the last boost pointed: the share of the surge it earned. */
  surgeShare: number;
  /** 1 once a rock has been passed close by, so that it counts only once. */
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
    fuel: tuning.startFuel,
    boostCharges: tuning.startCharges,
    engine: 'rocket',
    push: [0, 0, 0],
    thrusting: false,
    dodgeReady: 1,
    stall: 0,
    bellyNear: false,
    dodgeWasDown: false,
    dodgeSafe: 0,
    boostWasDown: false,
    surge: 0,
    surgeShare: 0,
    hull: TUNING.hull,
    invuln: 0,
    wispTaken: new Uint8Array(leg.wisps.length),
    orbTaken: new Uint8Array(leg.orbs.length),
    gateTaken: new Uint8Array(leg.gates.length),
    rockHit: new Uint8Array(leg.rocks.length),
    skimmed: new Uint8Array(leg.rocks.length),
    hits: 0,
    dodges: 0,
    stalls: 0,
    driftRemoved: 0,
    flipResets: 0,
    gateResets: 0,
    distanceResets: 0,
    nearMisses: 0,
    gates: 0,
    wisps: 0,
    orbs: 0,
    boosts: 0,
    fuelBurned: 0,
    emptySeconds: 0,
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

  s.dodgeSafe = Math.max(0, s.dodgeSafe - dt);

  s.engine = input.engine;
  if (input.engine === 'drive') bank(s, input, dt);
  else turn(s, input, dt);
  aim(s, input);
  boost(s, input);
  thrust(s, dt);
  dodge(s, input);
  hang(s, dt);
  if (!s.thrusting) stabilise(s, dt);
  pullIn(s, dt);

  s.vz = forwardSpeed(s.w) * rush(s, dt);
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
  refill(s, s.z - pz);

  touchRocks(s, px, py, pz, before);
  s.bellyNear = isBellyNear(s);
  collect(s);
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

/** How much faster the galaxy and its rocks go by than the player's clock. */
export function pace(w: number): number {
  return Math.min(TUNING.paceTop, TUNING.paceScale * pow(cosh(w), TUNING.pacePower));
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
  s.pitchRate = turnRate(t, s.pitchRate, pitch, t.pitchTorque, t.pitchDamping, 0, dt);
  s.yawRate = turnRate(t, s.yawRate, yaw, t.yawTorque, t.yawDamping, 0, dt);
  s.rollRate = turnRate(t, s.rollRate, roll, t.rollTorque, t.rollDamping, t.rollDampingHeld, dt);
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

/** `still` is the share of the damping that a stick held right over leaves. */
function turnRate(
  t: FlightTuning,
  rate: number,
  stick: number,
  torque: number,
  damping: number,
  still: number,
  dt: number,
): number {
  const held = clamp(stick, -1, 1);
  const kept = rate * exp(-damping * (1 - (1 - still) * Math.abs(held)) * dt);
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

/** Sets the push that the hands ask for. Turning aside, this is all that the engines differ in. */
function aim({ push, nose }: Flight, { engine, thrust, dirX, dirY }: FlightInput): void {
  if (engine === 'rocket') {
    for (let i = 0; i < 3; i++) push[i] = thrust ? nose[i]! : 0;
    return;
  }
  const isHeld = hypot(dirX, dirY) >= TUNING.minHeld;
  const x = isHeld ? dirX : 0;
  const y = isHeld ? dirY : 0;
  const z = thrust ? 1 : 0;
  const share = 1 / Math.max(1, Math.sqrt(x * x + y * y + z));
  push[0] = x * share;
  push[1] = y * share;
  push[2] = z * share;
}

/** A shove along the nose of a rocket, or along the push of the drive, or ahead when it has none. */
function boost(s: Flight, input: FlightInput): void {
  const isPressed = input.boost && !s.boostWasDown;
  s.boostWasDown = input.boost;
  if (!isPressed || s.boostCharges < 1) return;
  const [px, py, pz] = input.engine === 'rocket' ? s.nose : s.push;
  const length = Math.sqrt(px * px + py * py + pz * pz);
  const x = length > 0 ? px / length : 0;
  const y = length > 0 ? py / length : 0;
  const z = length > 0 ? pz / length : 1;
  s.boostCharges -= 1;
  s.boosts += 1;
  s.vx += x * s.tuning.boostSide;
  s.vy += y * s.tuning.boostSide;
  addRapidity(s, z * s.tuning.boostW);
  s.surge = s.tuning.surgeSeconds;
  s.surgeShare = Math.max(0, z);
  s.events.push({ type: 'boost', x, y, z });
}

/** Speed factor of the rush after a boost, fading evenly to nothing. */
function rush(s: Flight, dt: number): number {
  if (s.surge <= 0) return 1;
  const factor = 1 + (s.tuning.surge * s.surgeShare * s.surge) / s.tuning.surgeSeconds;
  s.surge = Math.max(0, s.surge - dt);
  return factor;
}

/** Banks the ship toward what is held, and rights it from any tumble it was in. Only for show. */
function bank(s: Flight, { dirX, dirY }: FlightInput, dt: number): void {
  s.pitchRate = 0;
  s.yawRate = 0;
  s.rollRate = 0;
  const share = 1 - exp(-dt / TUNING.leanSeconds);
  const length = hypot(dirX, dirY);
  const side = length >= TUNING.minHeld ? TUNING.leanSin / Math.max(1, length) : 0;
  const ahead = side > 0 ? TUNING.leanCos : 1;
  const { nose, up, right } = s;
  const seen = (axis: Dir) => dirX * side * axis[0] + dirY * side * axis[1] + ahead * axis[2];
  // Where the goal is, seen from the ship. Dead astern has no nearest way round, so go over the top.
  let above = seen(up);
  const beside = seen(right);
  const along = seen(nose);
  if (along < 0 && hypot(above, beside) < TUNING.minHeld) above = TUNING.minHeld;
  const off = hypot(above, beside);
  if (off > 0) {
    const angle = atan2(off, along) * share;
    rotate(nose, up, (angle * above) / off);
    rotate(nose, right, (angle * beside) / off);
  }
  rotate(up, right, atan2(right[1], up[1]) * share);
  square(s);
}

/** The part of the push across the leg goes into the side velocity, its part ahead into the rapidity. */
function thrust(s: Flight, dt: number): void {
  const { fuelBurn, thrustSide, thrustW } = s.tuning;
  const { push } = s;
  if (s.fuel <= 0) {
    push.fill(0);
    s.emptySeconds += dt;
  }
  const effort = Math.sqrt(push[0] * push[0] + push[1] * push[1] + push[2] * push[2]);
  s.thrusting = effort > 0;
  if (!s.thrusting) return;
  const burned = Math.min(s.fuel, fuelBurn * effort * dt);
  s.fuel -= burned;
  s.fuelBurned += burned;
  s.vx += push[0] * thrustSide * dt;
  s.vy += push[1] * thrustSide * dt;
  addRapidity(s, push[2] * thrustW * dt);
  if (s.fuel === 0) s.events.push({ type: 'empty' });
}

function addRapidity(s: Flight, dw: number): void {
  s.w = Math.min(TUNING.maxW, Math.max(s.entryW * TUNING.floorShare, s.w + dw));
  s.topW = Math.max(s.topW, s.w);
}

/** The charge comes back with the distance flown, so a faster ship has it sooner. */
function refill(s: Flight, flown: number): void {
  const { dodgeDistance } = s.tuning;
  if (dodgeDistance <= 0 || s.dodgeReady >= 1) return;
  s.dodgeReady = Math.min(1, s.dodgeReady + flown / dodgeDistance);
  if (s.dodgeReady < 1) return;
  s.distanceResets += 1;
  s.events.push({ type: 'dodgeReady' });
}

/** One press spends the charge: on a dodge with a direction held, on a stall without one. */
function dodge(s: Flight, input: FlightInput): void {
  const { dodgeSafeSeconds, moveSeconds } = s.tuning;
  const isPressed = input.dodge && !s.dodgeWasDown;
  s.dodgeWasDown = input.dodge;
  if (!isPressed) return;
  if (s.dodgeReady < 1) {
    s.events.push({ type: 'dodgeEmpty' });
    return;
  }
  s.dodgeReady = 0;
  const way = dodgeWay(s, input);
  if (way === null) {
    s.stall = moveSeconds;
    s.stalls += 1;
    s.events.push({ type: 'stall', x: s.x, y: s.y, z: s.z });
    return;
  }
  const [x, y, z] = way;
  const after = dodged(s.vx, s.vy, x, y, s.tuning);
  s.vx = after.x;
  s.vy = after.y;
  // A dodge breaks off a stall, which would swallow it.
  s.stall = 0;
  s.dodgeSafe = dodgeSafeSeconds;
  s.dodges += 1;
  s.driftRemoved += after.removed;
  s.events.push({ type: 'dodge', x, y, z, removed: after.removed });
}

/**
 * The unit direction of a dodge, or null for a stall. Roll counts as steering, as in Rocket League, so roll
 * held against the stick is a stall in either frame.
 */
function dodgeWay(s: Flight, input: FlightInput): Dir | null {
  const { dodgeFrame, dodgeMinStick } = s.tuning;
  const { dirX, dirY } = input;
  const seen = hypot(dirX, dirY);
  const across: Dir | null = seen >= dodgeMinStick ? [dirX / seen, dirY / seen, 0] : null;
  if (input.engine === 'drive') return across;
  const above = clamp(input.pitch, -1, 1);
  const beside = clamp(clamp(input.yaw, -1, 1) + clamp(input.roll, -1, 1), -1, 1);
  const held = hypot(above, beside);
  if (held < dodgeMinStick) return null;
  if (dodgeFrame === 'screen') return across;
  const u = above / held;
  const r = beside / held;
  const { up, right } = s;
  return [u * up[0] + r * right[0], u * up[1] + r * right[1], u * up[2] + r * right[2]];
}

/**
 * The side velocity after a dodge: what opposes it goes first, up to the cut, then the kick is added. (x, y)
 * is the part across the leg of its unit direction. The shorter that is, the weaker are both.
 */
export function dodged(
  vx: number,
  vy: number,
  x: number,
  y: number,
  { dodgeKick, dodgeCut }: FlightTuning,
): { x: number; y: number; removed: number } {
  const share = hypot(x, y);
  if (share === 0) return { x: vx, y: vy, removed: 0 };
  const against = Math.max(0, -(vx * x + vy * y) / share);
  const removed = Math.min(against, dodgeCut * share);
  const change = dodgeKick + removed / share;
  return { x: vx + x * change, y: vy + y * change, removed };
}

/** A stall waits for its delay, then lets no side velocity live until it ends, whatever pushes. */
function hang(s: Flight, dt: number): void {
  if (s.stall <= 0) return;
  const { moveSeconds, stallDelay, stallFade } = s.tuning;
  const begins = Math.max(0, moveSeconds - stallDelay);
  const before = Math.min(s.stall, begins);
  // The step may straddle the start or the end of the hang: only the seconds inside it count.
  const faded = before - Math.min(before, Math.max(0, s.stall - dt));
  if (s.stall >= begins && faded > 0) s.driftRemoved += hypot(s.vx, s.vy);
  s.stall = Math.max(0, s.stall - dt);
  if (faded <= 0) return;
  const keep = pow(stallFade, faded * TUNING.fadeRate);
  s.vx *= keep;
  s.vy *= keep;
}

function stabilise(s: Flight, dt: number): void {
  const speed = hypot(s.vx, s.vy);
  if (speed === 0) return;
  const keep = Math.max(0, 1 - (s.tuning.stabiliser * TUNING.stabiliserForce * dt) / speed);
  s.vx *= keep;
  s.vy *= keep;
}

/** Past the soft wall a current carries the ship back in, harmlessly. */
function pullIn(s: Flight, dt: number): void {
  const out = hypot(s.x, s.y);
  const past = out - s.tuning.softWall;
  if (past <= 0) return;
  const outward = (s.vx * s.x + s.vy * s.y) / out;
  const [atWall, most] = TUNING.wallPull as [number, number];
  const pull = lerp(atWall, most, Math.min(1, past / TUNING.wallDepth)) * dt;
  const change = Math.min(pull, outward + TUNING.wallReturn);
  if (change <= 0) return;
  s.vx -= (s.x / out) * change;
  s.vy -= (s.y / out) * change;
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
      hit(s, i, x, y);
    } else if (gap <= skimMargin && along <= 1 && s.skimmed[i] === 0) {
      // Past its closest point, so this can no longer turn into a hit.
      s.skimmed[i] = 1;
      if (s.invuln === 0) skim(s, i, x, y, z);
    }
  }
}

/** A close pass gives the charge back, but only to the underside. (x, y, z) is the ship, seen from the rock. */
function skim(s: Flight, index: number, x: number, y: number, z: number): void {
  const { skimBoosts, maxCharges } = s.tuning;
  const belly = isBellyTo(s, x, y, z);
  if (belly && recharge(s, 'skim', index)) {
    s.flipResets += 1;
    return;
  }
  if (belly && skimBoosts > 0 && s.boostCharges < maxCharges) {
    s.boostCharges = Math.min(maxCharges, s.boostCharges + skimBoosts);
    s.events.push({ type: 'skimBoost', index, x: s.x, y: s.y, z: s.z });
    return;
  }
  if (!belly) s.nearMisses += 1;
  s.events.push({ type: 'nearMiss', index, belly, x: s.x, y: s.y, z: s.z });
}

/** The underside of the ship faces a rock that it sees the ship at (x, y, z) from. */
function isBellyTo({ up, tuning }: Flight, x: number, y: number, z: number): boolean {
  const above = x * up[0] + y * up[1] + z * up[2];
  return above >= cos((tuning.skimCone * PI) / 180) * Math.sqrt(x * x + y * y + z * z);
}

function isBellyNear(s: Flight): boolean {
  const { rocks } = s.leg;
  for (let i = 0; i < rocks.length; i++) {
    const rock = rocks[i]!;
    const reach = rock.radius + SHIP_RADIUS_CU + 2 * s.tuning.skimMargin;
    const z = s.z - rock.z - rock.vz * s.t;
    if (z > reach || z < -reach || s.rockHit[i] === 1 || s.skimmed[i] === 1) continue;
    const x = s.x - rock.x - rock.vx * s.t;
    const y = s.y - rock.y - rock.vy * s.t;
    if (x * x + y * y + z * z <= reach * reach && isBellyTo(s, x, y, z)) return true;
  }
  return false;
}

/** Gives the charge of the dodge back, and says whether it was missing. */
function recharge(s: Flight, cause: 'gate' | 'skim', index: number): boolean {
  if (s.dodgeReady >= 1) return false;
  s.dodgeReady = 1;
  s.events.push({ type: 'flipReset', cause, index, x: s.x, y: s.y, z: s.z });
  return true;
}

/** A rock costs hull and speed, and shoves the ship off. (x, y) is where the ship is, seen from the rock. */
function hit(s: Flight, index: number, x: number, y: number): void {
  if (s.invuln > 0 || s.dodgeSafe > 0) return;
  const { invulnSeconds, hitW, hitShove } = s.tuning;
  s.rockHit[index] = 1;
  s.hull -= 1;
  s.hits += 1;
  s.invuln = invulnSeconds;
  addRapidity(s, -hitW);
  const off = hypot(x, y);
  s.vx += off > 0 ? (x / off) * hitShove : hitShove;
  s.vy += off > 0 ? (y / off) * hitShove : 0;
  s.events.push({ type: 'hit', index, x: s.x, y: s.y, z: s.z });
}

function collect(s: Flight): void {
  const { wispFuel, maxFuel, maxCharges, wispReach, orbReach } = s.tuning;
  const wisps = takeNear(s, 'wisp', s.leg.wisps, s.wispTaken, wispReach);
  s.wisps += wisps;
  s.fuel = Math.min(maxFuel, s.fuel + wisps * wispFuel);
  const orbs = takeNear(s, 'orb', s.leg.orbs, s.orbTaken, orbReach);
  s.orbs += orbs;
  s.boostCharges = Math.min(maxCharges, s.boostCharges + orbs);
}

/** Takes every pickup within reach and returns how many. */
function takeNear(
  s: Flight,
  type: 'wisp' | 'orb',
  pickups: FlightPickup[],
  taken: Uint8Array,
  reach: number,
): number {
  let count = 0;
  for (let i = 0; i < pickups.length; i++) {
    const { x, y, z } = pickups[i]!;
    const dz = s.z - z;
    if (dz > reach || dz < -reach || taken[i] === 1) continue;
    const dx = s.x - x;
    const dy = s.y - y;
    if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
    taken[i] = 1;
    count += 1;
    s.events.push({ type, index: i, x, y, z });
  }
  return count;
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
    if (s.tuning.gateReset && recharge(s, 'gate', i)) s.gateResets += 1;
  });
}
