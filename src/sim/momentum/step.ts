import { SHIP_RADIUS_CU } from '@/contracts/units';
import { atan2, clamp, cos, exp, hypot, lerp, PI, pow, sin, TAU } from '@/core/dmath';
import { fieldAt, spotOn } from './plates';
import type {
  Dir,
  FlightEvent,
  FlightGate,
  FlightInput,
  FlightLeg,
  FlightMist,
  FlightOutcome,
  FlightPickup,
  FlightRock,
  FlightState,
  FlightTuning,
} from './types';
import { addPull, dragToward, gasAt } from './world';

/**
 * Raise it with every change to how a flight goes, or to the starting values, since runs recorded before then no
 * longer fly the same. The test of the stored run fails when it has to be raised.
 */
export const RULES_VERSION = 3;

/** Starting values, from the feel spec of the prototype. The turning is Rocket League's, but stops sooner. */
export const FLIGHT_TUNING: Readonly<FlightTuning> = {
  entrySpeed: 160,
  thrust: 120,
  brake: 80,
  brakeFuel: 4,
  slipAssist: false,
  slipForce: 60,
  topSpeed: 600,
  ceiling: 900,
  fuelBurn: 4,
  reserveThrust: 0.25,
  startFuel: 60,
  maxFuel: 100,
  wispFuel: 6,
  startCharges: 3,
  maxCharges: 3,
  boostKick: 150,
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
  skimW: 0.01,
  skimBoosts: 0,
  dodgeSafeSeconds: 0,
  moveSeconds: 0.65,
  stallDelay: 0.15,
  stallCut: 200,
  stallFade: 0.65,
  stallKeepsNose: false,
  hitW: 0.1,
  hitShove: 50,
  invulnSeconds: 1,
  skimMargin: 15,
  skimCone: 45,
  skimSpeed: 60,
  glideCone: 30,
  glidePath: 10,
  glidePathEnd: 25,
  glideDamp: 4,
  glideSeconds: 0.3,
  gateW: 0.15,
  ringChain: true,
  chainW: 0.06,
  chainStep: 0.01,
  chainShare: 0.7,
  wispReach: 14,
  orbReach: 20,
  softWall: 550,
  endWall: 300,
  clock: 120,
};

/** Mist that carries a pilot who has never flown: with thrust held the ship settles near 140 cu/s. */
export const MIST: Readonly<Omit<FlightMist, 'tube' | 'holes'>> = {
  drag: 0.85,
  pull: 140,
  fuel: 2,
  edge: 60,
};

/**
 * Steady flight, an optional switch: laid over the tuning, it sends the ship where its nose points while it
 * thrusts. It flies no faster than the ship enters, so that a careful pilot loses nothing by flying free.
 */
export const STEADY_FLIGHT: Readonly<
  Pick<FlightTuning, 'slipAssist' | 'slipForce' | 'topSpeed' | 'fuelBurn'>
> = { slipAssist: true, slipForce: 120, topSpeed: 160, fuelBurn: 2 };

const TUNING = {
  hull: 4,
  maxW: 5,
  /** Par of a course that names none, against crossing it straight at the speed that ships enter with. */
  parShare: 1.25,
  /** The ship never falls below this share of its entry rapidity. */
  floorShare: 0.5,
  /** Pull back inside the soft wall, cu/s²: at the wall, and from `wallDepth` cu beyond it. */
  wallPull: [150, 300],
  wallDepth: 200,
  /** It lets go of a ship that comes back in at this speed, cu/s, so that nobody is thrown across the leg. */
  wallReturn: 60,
  /** With more fuel than this a tank that ran empty counts as filled again. */
  refilled: 1,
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
  /** The velocity that a stall leaves the ship with, set as its hang begins. */
  hangV: Dir;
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
    vz: tuning.entrySpeed,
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
    braking: false,
    dodgeReady: 1,
    stall: 0,
    bellyNear: false,
    gliding: -1,
    glideTime: 0,
    mist: 0,
    dodgeWasDown: false,
    dodgeSafe: 0,
    boostWasDown: false,
    hangV: [0, 0, 0],
    hull: TUNING.hull,
    invuln: 0,
    wispTaken: new Uint8Array(leg.wisps.length),
    orbTaken: new Uint8Array(leg.orbs.length),
    gateTaken: new Uint8Array(leg.gates.length),
    rockHit: new Uint8Array(leg.rocks.length),
    plateSkimmed: new Uint8Array(leg.plates?.length ?? 0),
    skimmed: new Uint8Array(leg.rocks.length),
    hits: 0,
    dodges: 0,
    stalls: 0,
    driftRemoved: 0,
    flipResets: 0,
    gateResets: 0,
    distanceResets: 0,
    skims: 0,
    nearMisses: 0,
    gates: 0,
    wisps: 0,
    orbs: 0,
    boosts: 0,
    fuelBurned: 0,
    isDry: tuning.startFuel <= 0,
    emptySeconds: 0,
    chain: 0,
    chainLeft: 0,
    longestChain: 0,
    secondsLeft: tuning.clock,
    towed: false,
    outcome: null,
  };
}

/** Seconds to beat for a star. */
export function parOf({ leg, tuning }: Flight): number {
  return leg.par ?? (TUNING.parShare * leg.length) / tuning.entrySpeed;
}

/** Arrived unhurt, through every ring, and inside par. A towed ship earns none. */
export function flightStars(s: Flight): [unhurt: boolean, gates: boolean, inPar: boolean] {
  if (s.outcome !== 'arrived' || s.towed) return [false, false, false];
  return [
    s.hits === 0,
    s.leg.gates.every((g, i) => g.isBonus || s.gateTaken[i] === 1),
    s.seconds <= parOf(s),
  ];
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
  thrust(s, input, dt);
  if (s.tuning.slipAssist && s.thrusting && s.engine === 'rocket') gripSlide(s, dt);
  brake(s, input, dt);
  dodge(s, input);
  hang(s, dt);
  if (!s.thrusting) stabilise(s, dt);
  pullIn(s, dt);
  drift(s, dt);
  holdCeiling(s);

  const from: Dir = [s.x, s.y, s.z];
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.z += s.vz * dt;
  s.seconds += dt;
  s.t = s.seconds;
  s.secondsLeft = Math.max(0, s.tuning.clock - s.seconds);
  refill(s, speedOf(s) * dt);

  touchRocks(s, from, s.t - dt);
  touchPlates(s, from);
  s.bellyNear = isBellyNear(s);
  collect(s);
  drainChain(s, dt);
  s.leg.gates.forEach((gate, i) => {
    if (s.gateTaken[i] === 0 && isThrough(s, from, gate)) takeGate(s, i);
  });
  if (s.hull <= 0) finish(s, 'wrecked', 'wreck');
  else if (isThrough(s, from, s.leg.destination)) finish(s, 'arrived', 'arrive');
  else if (s.secondsLeft <= 0) tow(s);
}

/** The clock never ends a flight in a dead end: the ship is towed to the gate. */
function tow(s: Flight): void {
  s.towed = true;
  s.hull = Math.max(1, s.hull - 1);
  finish(s, 'arrived', 'miss');
}

function finish(s: Flight, outcome: FlightOutcome, type: FlightEvent['type']): void {
  s.outcome = outcome;
  s.events.push({ type, x: s.x, y: s.y, z: s.z });
}

function speedOf({ vx, vy, vz }: FlightState): number {
  return Math.sqrt(vx * vx + vy * vy + vz * vz);
}

/** Adds to the velocity. At the top speed that can only turn it, not lengthen it. */
function accelerate(s: Flight, dx: number, dy: number, dz: number): void {
  const most = Math.max(s.tuning.topSpeed, speedOf(s));
  s.vx += dx;
  s.vy += dy;
  s.vz += dz;
  const speed = speedOf(s);
  if (speed <= most) return;
  s.vx *= most / speed;
  s.vy *= most / speed;
  s.vz *= most / speed;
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
function aim({ push, nose }: Flight, { engine, thrust, dirX, dirY, dirZ = 0 }: FlightInput): void {
  const throttle = clamp(Number(thrust), 0, 1);
  if (engine === 'rocket') {
    for (let i = 0; i < 3; i++) push[i] = nose[i]! * throttle;
    return;
  }
  const isHeld = hypot(hypot(dirX, dirY), dirZ) >= TUNING.minHeld;
  const x = isHeld ? dirX : 0;
  const y = isHeld ? dirY : 0;
  const z = (isHeld ? dirZ : 0) + throttle;
  const share = 1 / Math.max(1, Math.sqrt(x * x + y * y + z * z));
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
  const { boostKick } = s.tuning;
  accelerate(s, x * boostKick, y * boostKick, z * boostKick);
  s.events.push({ type: 'boost', x, y, z });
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

/** Pushes the same in every direction, and burns fuel for it. */
function thrust(s: Flight, { brake: isBraking }: FlightInput, dt: number): void {
  const { fuelBurn } = s.tuning;
  const { push } = s;
  if (s.fuel > TUNING.refilled) s.isDry = false;
  if (s.isDry) s.emptySeconds += dt;
  if (isBraking) push.fill(0);
  const effort = Math.sqrt(push[0] * push[0] + push[1] * push[1] + push[2] * push[2]);
  s.thrusting = effort > 0;
  if (!s.thrusting) return;
  // What the fuel does not cover comes from the reserve.
  const fed = burn(s, fuelBurn * effort * dt);
  const share = fed + (1 - fed) * s.tuning.reserveThrust;
  for (let i = 0; i < 3; i++) push[i] = push[i]! * share;
  const kick = s.tuning.thrust * dt;
  accelerate(s, push[0] * kick, push[1] * kick, push[2] * kick);
}

/** Burns so much fuel, or what is left of it, and returns the share that there was. */
function burn(s: Flight, wanted: number): number {
  if (s.fuel <= 0) return 0;
  if (wanted <= 0) return 1;
  const burned = Math.min(s.fuel, wanted);
  s.fuel -= burned;
  s.fuelBurned += burned;
  if (s.fuel === 0 && !s.isDry) {
    s.isDry = true;
    s.events.push({ type: 'empty' });
  }
  return burned / wanted;
}

/** The brake pushes against the velocity until the ship is at rest, wherever the nose points. */
function brake(s: Flight, input: FlightInput, dt: number): void {
  const speed = speedOf(s);
  s.braking = input.brake === true && speed > 0 && s.fuel > 0;
  if (!s.braking) return;
  const most = s.tuning.brake * dt;
  const needed = Math.min(1, speed / most);
  const lost = (most * needed * burn(s, s.tuning.brakeFuel * needed * dt)) / speed;
  s.vx -= s.vx * lost;
  s.vy -= s.vy * lost;
  s.vz -= s.vz * lost;
}

/** The part of the velocity that is not along the nose. */
function slideOf({ vx, vy, vz, nose }: FlightState): Dir {
  const along = vx * nose[0] + vy * nose[1] + vz * nose[2];
  return [vx - along * nose[0], vy - along * nose[1], vz - along * nose[2]];
}

/** Slip assist: thrust against the slide, paid for in proportion, so that the ship goes where it points. */
function gripSlide(s: Flight, dt: number): void {
  const { slipForce, thrust: force, fuelBurn } = s.tuning;
  const [x, y, z] = slideOf(s);
  const slide = Math.sqrt(x * x + y * y + z * z);
  if (slide === 0) return;
  const push = Math.min(slide, slipForce * dt);
  const lost = (push * burn(s, (fuelBurn * push) / force)) / slide;
  s.vx -= x * lost;
  s.vy -= y * lost;
  s.vz -= z * lost;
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
  const { change, removed } = dodged(s, way, s.tuning);
  accelerate(s, x * change, y * change, z * change);
  // A dodge breaks off a stall, which would swallow it.
  s.stall = 0;
  s.dodgeSafe = dodgeSafeSeconds;
  s.dodges += 1;
  s.driftRemoved += removed;
  s.events.push({ type: 'dodge', x, y, z, removed });
}

/**
 * The unit direction of a dodge, or null for a stall. Roll counts as steering, as in Rocket League, so roll
 * held against the stick is a stall in either frame.
 */
function dodgeWay(s: Flight, input: FlightInput): Dir | null {
  const { dodgeFrame, dodgeMinStick } = s.tuning;
  const { dirX, dirY, dirZ = 0 } = input;
  const size = hypot(hypot(dirX, dirY), dirZ);
  const seen: Dir | null = size >= dodgeMinStick ? [dirX / size, dirY / size, dirZ / size] : null;
  if (input.engine === 'drive') return seen;
  const above = clamp(input.pitch, -1, 1);
  const beside = clamp(clamp(input.yaw, -1, 1) + clamp(input.roll, -1, 1), -1, 1);
  const held = hypot(above, beside);
  if (held < dodgeMinStick) return null;
  if (dodgeFrame === 'screen') return seen;
  const u = above / held;
  const r = beside / held;
  const { up, right } = s;
  return [u * up[0] + r * right[0], u * up[1] + r * right[1], u * up[2] + r * right[2]];
}

/** What a dodge along the unit vector `way` does: first it cuts the speed against it, then it adds its kick. */
export function dodged(
  { vx, vy, vz }: Pick<FlightState, 'vx' | 'vy' | 'vz'>,
  way: Readonly<Dir>,
  { dodgeKick, dodgeCut }: FlightTuning,
): { change: number; removed: number } {
  const against = -(vx * way[0] + vy * way[1] + vz * way[2]);
  const removed = Math.min(dodgeCut, Math.max(0, against));
  return { change: dodgeKick + removed, removed };
}

/**
 * A stall waits for its delay. Then the ship sinks to the velocity it keeps, which is none unless it was
 * faster than the cut, and every push meanwhile is swallowed.
 */
function hang(s: Flight, dt: number): void {
  if (s.stall <= 0) return;
  const { moveSeconds, stallDelay, stallCut, stallFade, stallKeepsNose } = s.tuning;
  const begins = Math.max(0, moveSeconds - stallDelay);
  const before = Math.min(s.stall, begins);
  // The step may straddle the start or the end of the hang: only the seconds inside it count.
  const faded = before - Math.min(before, Math.max(0, s.stall - dt));
  const { hangV } = s;
  if (s.stall >= begins && faded > 0) {
    const [x, y, z]: Dir = stallKeepsNose ? slideOf(s) : [s.vx, s.vy, s.vz];
    const speed = Math.sqrt(x * x + y * y + z * z);
    const cut = Math.min(speed, stallCut);
    const kept = speed > 0 ? 1 - cut / speed : 0;
    hangV[0] = s.vx - x * (1 - kept);
    hangV[1] = s.vy - y * (1 - kept);
    hangV[2] = s.vz - z * (1 - kept);
    s.driftRemoved += cut;
  }
  s.stall = Math.max(0, s.stall - dt);
  if (faded <= 0) return;
  const left = pow(stallFade, faded * TUNING.fadeRate);
  s.vx = lerp(hangV[0], s.vx, left);
  s.vy = lerp(hangV[1], s.vy, left);
  s.vz = lerp(hangV[2], s.vz, left);
}

/** Stops the drift of a coasting ship across its nose. */
function stabilise(s: Flight, dt: number): void {
  const [x, y, z] = slideOf(s);
  const speed = Math.sqrt(x * x + y * y + z * z);
  if (speed === 0) return;
  const lost = Math.min(1, (s.tuning.stabiliser * TUNING.stabiliserForce * dt) / speed);
  s.vx -= x * lost;
  s.vy -= y * lost;
  s.vz -= z * lost;
}

/** Past the soft wall, or beyond either end, a current carries the ship back in, harmlessly. */
function pullIn(s: Flight, dt: number): void {
  const { bounds, length } = s.leg;
  if (bounds) {
    s.vx += backIn(s.x, s.vx, bounds.x, dt);
    s.vy += backIn(s.y, s.vy, bounds.y, dt);
    s.vz += backIn(s.z, s.vz, bounds.z, dt);
    return;
  }
  const { softWall, endWall } = s.tuning;
  const out = hypot(s.x, s.y);
  if (out > softWall) {
    const x = s.x / out;
    const y = s.y / out;
    const change = current(out - softWall, s.vx * x + s.vy * y, dt);
    s.vx -= x * change;
    s.vy -= y * change;
  }
  s.vz += backIn(s.z, s.vz, [-endWall, length + endWall], dt);
}

function backIn(at: number, v: number, [from, to]: readonly [number, number], dt: number): number {
  return current(from - at, -v, dt) - current(at - to, v, dt);
}

/** How much the current changes a velocity in a step, `past` cu beyond an edge and moving `outward`. */
function current(past: number, outward: number, dt: number): number {
  if (past <= 0) return 0;
  const [atWall, most] = TUNING.wallPull as [number, number];
  const pull = lerp(atWall, most, Math.min(1, past / TUNING.wallDepth)) * dt;
  return Math.max(0, Math.min(pull, outward + TUNING.wallReturn));
}

/** Gas and heavy things push the ship whatever it does, also while it hangs. The stream's speed is not theirs. */
function drift(s: Flight, dt: number): void {
  const { mist, pulls, plates } = s.leg;
  const v: Dir = [s.vx, s.vy, s.vz];
  // While the ship hangs it sinks to `hangV`, so what the course does has to reach that too.
  const moved = s.stall > 0 ? [v, s.hangV] : [v];
  if (mist) soak(s, mist, moved, dt);
  if (pulls || plates) {
    const force: Dir = [0, 0, 0];
    for (const pull of pulls ?? []) addPull(pull, s, force);
    glide(s, force, dt);
    for (const m of moved) for (let i = 0; i < 3; i++) m[i] = m[i]! + force[i]! * dt;
  }
  [s.vx, s.vy, s.vz] = v;
}

/** The mist pulls velocities toward its own, and feeds the ship. */
function soak(s: Flight, mist: readonly FlightMist[], moved: readonly Dir[], dt: number): void {
  const wasIn = s.mist > 0;
  const gas = gasAt(mist, s);
  s.mist = gas?.thick ?? 0;
  if (wasIn !== s.mist > 0) {
    s.events.push({ type: wasIn ? 'mistOut' : 'mistIn', x: s.x, y: s.y, z: s.z });
  }
  if (!gas) return;
  for (const v of moved) dragToward(v, gas, dt);
  s.fuel = Math.min(s.tuning.maxFuel, s.fuel + gas.fuel * gas.thick * dt);
}

function holdCeiling(s: Flight): void {
  const speed = speedOf(s);
  const { ceiling } = s.tuning;
  if (speed <= ceiling) return;
  s.vx *= ceiling / speed;
  s.vy *= ceiling / speed;
  s.vz *= ceiling / speed;
}

/** Where a rock is at a time. `out` is filled and returned. */
export function rockAt({ x, y, z, vx, vy, vz, swing }: FlightRock, t: number, out: Dir): Dir {
  out[0] = x + vx * t;
  out[1] = y + vy * t;
  out[2] = z + vz * t;
  if (!swing) return out;
  const turn = (TAU * t) / swing.seconds;
  const a = sin(turn);
  const b = cos(turn);
  out[0] += swing.ax * a + swing.bx * b;
  out[1] += swing.ay * a + swing.by * b;
  out[2] += swing.az * a + swing.bz * b;
  return out;
}

const was: Dir = [0, 0, 0];
const is: Dir = [0, 0, 0];

/** Swept over the step and relative to each rock, so nothing passes through anything. */
function touchRocks(s: Flight, [px, py, pz]: Dir, before: number): void {
  const { rocks } = s.leg;
  const { skimMargin, skimSpeed } = s.tuning;
  const slowest = skimSpeed * (s.t - before);
  for (let i = 0; i < rocks.length; i++) {
    if (s.rockHit[i] === 1) continue;
    const rock = rocks[i]!;
    const reach = rock.radius + SHIP_RADIUS_CU;
    rockAt(rock, before, was);
    rockAt(rock, s.t, is);
    const az = pz - was[2];
    const dz = s.z - is[2] - az;
    if (Math.abs(az) > reach + skimMargin + Math.abs(dz)) continue;
    const ax = px - was[0];
    const ay = py - was[1];
    const dx = s.x - is[0] - ax;
    const dy = s.y - is[1] - ay;
    const moved = dx * dx + dy * dy + dz * dz;
    const along = -(ax * dx + ay * dy + az * dz) / (moved || 1);
    const f = Math.min(1, Math.max(0, along));
    const x = ax + dx * f;
    const y = ay + dy * f;
    const z = az + dz * f;
    const gap = Math.sqrt(x * x + y * y + z * z) - reach;
    // A ship that a star has just thrown starts on its surface, on its way out.
    if (gap <= 0 && rock.shove !== undefined && along <= 0) continue;
    if (gap <= 0) {
      hit(s, i, x, y, z);
    } else if (
      gap <= skimMargin &&
      along <= 1 &&
      s.skimmed[i] === 0 &&
      moved >= slowest * slowest
    ) {
      // It is past its closest point.
      s.skimmed[i] = 1;
      if (s.invuln === 0) skim(s, i, x, y, z);
    }
  }
}

/** A close pass pays, but only with the underside to the rock. (x, y, z) is the ship, seen from the rock. */
function skim(s: Flight, index: number, x: number, y: number, z: number): void {
  if (isBellyTo(s, x, y, z)) {
    paySkim(s, { index });
    return;
  }
  s.nearMisses += 1;
  s.events.push({ type: 'nearMiss', index, x: s.x, y: s.y, z: s.z });
}

function paySkim(s: Flight, what: { index: number } | { plate: number }): void {
  const { skimW, skimBoosts, maxCharges } = s.tuning;
  const at = { ...what, x: s.x, y: s.y, z: s.z };
  s.skims += 1;
  addRapidity(s, skimW);
  s.events.push({ type: 'skim', gain: skimW, ...at });
  if (recharge(s, 'skim', what)) s.flipResets += 1;
  else if (skimBoosts > 0 && s.boostCharges < maxCharges) {
    s.boostCharges = Math.min(maxCharges, s.boostCharges + skimBoosts);
    s.events.push({ type: 'skimBoost', ...at });
  }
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
    if (s.rockHit[i] === 1 || s.skimmed[i] === 1) continue;
    rockAt(rock, s.t, is);
    const z = s.z - is[2];
    if (z > reach || z < -reach) continue;
    const x = s.x - is[0];
    const y = s.y - is[1];
    if (x * x + y * y + z * z <= reach * reach && isBellyTo(s, x, y, z)) return true;
  }
  return false;
}

/** Gives the charge of the dodge back, and says whether it was missing. */
function recharge(
  s: Flight,
  cause: 'gate' | 'skim',
  what: { index: number } | { plate: number },
): boolean {
  if (s.dodgeReady >= 1) return false;
  s.dodgeReady = 1;
  s.events.push({ type: 'flipReset', cause, ...what, x: s.x, y: s.y, z: s.z });
  return true;
}

/** A rock costs hull and cruise speed, and shoves the ship off. (x, y, z) is the ship, seen from the rock. */
function hit(s: Flight, index: number, x: number, y: number, z: number): void {
  const rock = s.leg.rocks[index]!;
  const off = Math.sqrt(x * x + y * y + z * z);
  // From its very middle any way is out.
  const way: Dir = off > 0 ? [x / off, y / off, z / off] : [0, 1, 0];
  if (rock.shove !== undefined) {
    const [rx, ry, rz] = rockAt(rock, s.t, [0, 0, 0]);
    const reach = rock.radius + SHIP_RADIUS_CU;
    throwOff(s, [rx + way[0] * reach, ry + way[1] * reach, rz + way[2] * reach], way, rock.shove);
  }
  if (!harm(s)) return;
  if (rock.shove === undefined) {
    s.rockHit[index] = 1;
    const { hitShove } = s.tuning;
    s.vx += way[0] * hitShove;
    s.vy += way[1] * hitShove;
    s.vz += way[2] * hitShove;
    holdCeiling(s);
  }
  s.events.push({ type: 'hit', index, x: s.x, y: s.y, z: s.z });
}

/** What running into something costs. False while the ship is safe from harm. */
function harm(s: Flight): boolean {
  if (s.invuln > 0 || s.dodgeSafe > 0) return false;
  s.hull -= 1;
  s.hits += 1;
  s.invuln = s.tuning.invulnSeconds;
  addRapidity(s, -s.tuning.hitW);
  return true;
}

/** Puts the ship on the surface it ran into, and sends it off along `way`, this fast at least. */
function throwOff(s: Flight, [x, y, z]: Dir, way: Readonly<Dir>, speed: number): void {
  s.x = x;
  s.y = y;
  s.z = z;
  const more = Math.max(0, speed - (s.vx * way[0] + s.vy * way[1] + s.vz * way[2]));
  s.vx += way[0] * more;
  s.vy += way[1] * more;
  s.vz += way[2] * more;
  s.stall = 0;
  holdCeiling(s);
}

/** A plate stops a ship from either side, swept over the step, and does not give way. */
function touchPlates(s: Flight, [x, y, z]: Dir): void {
  s.leg.plates?.forEach((plate, i) => {
    const before = spotOn(plate, { x, y, z });
    const now = spotOn(plate, s);
    const side = before.height < 0 ? -1 : 1;
    const [high, low] = [before.height * side, now.height * side];
    if (low >= SHIP_RADIUS_CU || low >= high) return;
    // Where on the step it reached the hull. One that comes in over the edge is there already.
    const f = clamp((high - SHIP_RADIUS_CU) / (high - low), 0, 1);
    const met = { x: lerp(x, s.x, f), y: lerp(y, s.y, f), z: lerp(z, s.z, f) };
    let spot = spotOn(plate, met);
    if (!spot.isOver) {
      if (!now.isOver || low <= -SHIP_RADIUS_CU) return;
      spot = now;
      Object.assign(met, { x: s.x, y: s.y, z: s.z });
    }
    const n = spot.normal;
    const way: Dir = [n[0] * side, n[1] * side, n[2] * side];
    const out = SHIP_RADIUS_CU - spot.height * side;
    const place: Dir = [met.x + way[0] * out, met.y + way[1] * out, met.z + way[2] * out];
    throwOff(s, place, way, s.tuning.hitShove);
    if (harm(s)) s.events.push({ type: 'hit', plate: i, x: s.x, y: s.y, z: s.z });
  });
}

/** Adds what the fields of the plates do, and keeps count of the glide. */
function glide(s: Flight, force: Dir, dt: number): void {
  let gliding = -1;
  s.leg.plates?.forEach((plate, i) => {
    const held = fieldAt(plate, spotOn(plate, s), s.up, [s.vx, s.vy, s.vz], s.tuning);
    if (!held) return;
    for (let k = 0; k < 3; k++) force[k] = force[k]! + held.force[k]!;
    if (held.isLine && gliding < 0) gliding = i;
  });
  s.glideTime = gliding >= 0 && gliding === s.gliding ? s.glideTime + dt : 0;
  s.gliding = gliding;
  if (gliding < 0 || s.plateSkimmed[gliding] === 1 || s.invuln > 0) return;
  if (s.glideTime < s.tuning.glideSeconds) return;
  s.plateSkimmed[gliding] = 1;
  paySkim(s, { plate: gliding });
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

const ALONG: Readonly<Dir> = [0, 0, 1];

/** The last step went through the disc of a ring, from either side. */
function isThrough(s: Flight, from: Readonly<Dir>, ring: FlightGate): boolean {
  const [nx, ny, nz] = ring.normal ?? ALONG;
  const ax = from[0] - ring.x;
  const ay = from[1] - ring.y;
  const az = from[2] - ring.z;
  const bx = s.x - ring.x;
  const by = s.y - ring.y;
  const bz = s.z - ring.z;
  const a = ax * nx + ay * ny + az * nz;
  const b = bx * nx + by * ny + bz * nz;
  if (a < 0 === b < 0) return false;
  const f = a / (a - b);
  const x = lerp(ax, bx, f);
  const y = lerp(ay, by, f);
  const z = lerp(az, bz, f);
  return x * x + y * y + z * z <= ring.radius * ring.radius;
}

function drainChain(s: Flight, dt: number): void {
  if (s.chain === 0) return;
  s.chainLeft = Math.max(0, s.chainLeft - dt);
  if (s.chainLeft > 0) return;
  if (s.chain > 1) s.events.push({ type: 'chainBreak', chain: s.chain });
  s.chain = 0;
}

/** Counts a ring into the chain, and returns the rapidity it is worth. */
function growChain(s: Flight): number {
  const { ringChain, chainW, chainStep, chainShare, gateW } = s.tuning;
  const { par, gates } = s.leg;
  if (!ringChain || par === undefined) return gateW;
  s.chain += 1;
  s.chainLeft = (chainShare * par) / (gates.filter((g) => !g.isBonus).length + 1);
  s.longestChain = Math.max(s.longestChain, s.chain);
  return chainW + chainStep * (s.chain - 1);
}

function takeGate(s: Flight, index: number): void {
  const { x, y, z } = s.leg.gates[index]!;
  s.gateTaken[index] = 1;
  s.gates += 1;
  const gain = growChain(s);
  addRapidity(s, gain);
  s.events.push({ type: 'gate', index, gain, x, y, z });
  if (s.chain > 1) s.events.push({ type: 'chainGrow', chain: s.chain, x, y, z });
  if (s.tuning.gateReset && recharge(s, 'gate', { index })) s.gateResets += 1;
}
