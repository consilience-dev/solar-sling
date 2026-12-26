import { atan2, clamp, cos, exp, hypot, lerp, PI, pow, sin } from '@/core/dmath';
import { endSling, type GasAt, holdSling, swing } from './sling';
import type { Dir, Ship, ShipEvent, ShipInput, ShipTuning, Tell } from './types';

/** The step that the ship is tuned for. */
export const STEP_SECONDS = 1 / 120;

/** Starting values, from the feel spec of the prototype. The turning is Rocket League's, but stops sooner. */
export const SHIP_TUNING: Readonly<ShipTuning> = {
  radius: 2,
  entrySpeed: 160,
  thrust: 120,
  reverse: 60,
  reverseFuel: 2,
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
  keelBite: 300,
  keelGrip: 4,
  keelDodge: 0.5,
  keelOpens: 0.15,
  scrubCharge: 4,
  leadMost: 20,
  leadSettle: 14,
  leadReturn: 10,
  leadSwing: 3.5,
  leadDodge: 1,
  leadSlow: 40,
  leadFast: 120,
  dodgeFrame: 'ship',
  dodgeKick: 90,
  dodgeKickGrowth: 0.9,
  dodgeCut: 150,
  dodgeMinStick: 0.3,
  dodgeDistance: 1000,
  fieldReach: 30,
  fieldCone: 30,
  fieldForce: 360,
  fieldMost: 1000,
  fieldSoft: 40,
  fieldHard: 90,
  fieldBounce: 0.8,
  glideDrag: 0.02,
  glideSeconds: 0.3,
  slingReach: 120,
  slingLeast: 30,
  slingLean: 5,
  slingPull: 1000,
  slingParts: 2,
  slingBurn: 120,
  slingDry: 250,
  slingReturn: 0,
  slingGrip: 0,
  slingWait: 0.3,
  dodgeSafeSeconds: 0.3,
  dodgeShell: 5,
  moveSeconds: 0.65,
  stallDelay: 0.15,
  stallCut: 200,
  stallFade: 0.65,
  stallKeepsNose: false,
};

/**
 * Steady flight, an optional switch: laid over the tuning, it sends the ship where its nose points while it
 * thrusts. It flies no faster than the ship enters, so that a careful pilot loses nothing by flying free.
 */
export const STEADY_FLIGHT: Readonly<
  Pick<ShipTuning, 'slipAssist' | 'slipForce' | 'topSpeed' | 'fuelBurn'>
> = { slipAssist: true, slipForce: 120, topSpeed: 160, fuelBurn: 2 };

/** Ahead for the gravity drive. */
const AHEAD: Readonly<Dir> = [0, 0, 1];

const TUNING = {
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
  /** Less far aside than this the way lies straight ahead or astern. */
  astern: 1e-3,
  /** Shorter directions than this mean that none is held. */
  minHeld: 0.05,
  /** `stallFade` is per one of these, whatever the step, 1/s. */
  fadeRate: 120,
};

/** `tuning` is kept, not copied, so whoever owns it can change it while the ship flies. */
export function createShip(tuning: ShipTuning = { ...SHIP_TUNING }): Ship {
  return {
    tuning,
    seconds: 0,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: tuning.entrySpeed,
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
    reverse: 0,
    braking: false,
    dodgeReady: 1,
    keel: [0, 0, 0],
    keelOpen: 1,
    finOpen: 1,
    drifting: false,
    leadWait: 0,
    travel: [0, 0, 0],
    keelWait: 0,
    sling: null,
    goal: null,
    slingWasDown: false,
    slingWait: 0,
    stall: 0,
    dodgeWasDown: false,
    dodgeSafe: 0,
    boostWasDown: false,
    hangV: [0, 0, 0],
    gas: [0, 0, 0],
    gliding: -1,
    glideTime: 0,
    fieldPress: 0,
    landing: 'none',
    landed: -1,
    landedAt: 0,
    dodges: 0,
    glides: 0,
    bounces: 0,
    stalls: 0,
    driftRemoved: 0,
    scrubbed: 0,
    driftSeconds: 0,
    distanceResets: 0,
    slings: 0,
    slingSeconds: 0,
    slingFuel: 0,
    boosts: 0,
    fuelBurned: 0,
    isDry: tuning.startFuel <= 0,
    emptySeconds: 0,
  };
}

/** One step of a ship on its own in empty space. Call it with a fixed, small step. */
export function stepShip(
  s: Ship,
  input: ShipInput,
  tell: Tell<ShipEvent>,
  dt = STEP_SECONDS,
): void {
  steerShip(s, input, tell, dt);
  moveShip(s, tell, dt);
}

/**
 * The first half of a step: what the pilot does to the velocity. Pushes from outside come after it. `gasAt` tells how the
 * gas moves where the knot of a sling lands.
 */
export function steerShip(
  s: Ship,
  input: ShipInput,
  tell: Tell<ShipEvent>,
  dt: number,
  gasAt?: GasAt,
): void {
  s.dodgeSafe = Math.max(0, s.dodgeSafe - dt);
  s.engine = input.engine;
  if (input.engine === 'drive') bank(s, input, dt);
  else turn(s, input, dt);
  aim(s, input);
  boost(s, input, tell);
  thrust(s, input, dt, tell);
  reverse(s, input, dt, tell);
  if (s.tuning.slipAssist && s.thrusting && s.engine === 'rocket') gripSlide(s, dt, tell);
  brake(s, input, dt, tell);
  holdSling(s, input, tell, gasAt);
  dodge(s, input, tell);
  hang(s, dt);
  if (!s.thrusting) stabilise(s, dt);
  bite(s, input, dt, tell);
}

/** The second half: it goes where its velocity takes it. */
export function moveShip(s: Ship, tell: Tell<ShipEvent>, dt: number): void {
  holdCeiling(s);
  swing(s, tell, dt);
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.z += s.vz * dt;
  s.seconds += dt;
  refill(s, speedOf(s) * dt, tell);
}

/**
 * Rocket League's turning: the stick is a force up to a top rate, and the ship is damped as far as the stick
 * is let go. A flick is a small turn, and holding on spins the ship.
 */
function turn(s: Ship, input: ShipInput, dt: number): void {
  const { pitch, yaw, roll } = input;
  const t = s.tuning;
  const steadied = steady(s, input, dt);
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
  if (steadied) {
    const { hold } = steadied;
    s.pitchRate = lerp(s.pitchRate, steadied.pitch, hold);
    s.yawRate = lerp(s.yawRate, steadied.yaw, hold);
    s.rollRate = lerp(s.rollRate, clamp(r, -most, most), hold);
  }
  rotate(s.nose, s.up, s.pitchRate * dt);
  rotate(s.nose, s.right, s.yawRate * dt);
  rotate(s.up, s.right, s.rollRate * dt);
  square(s);
}

/**
 * The keel holds the nose near the way that the ship goes: the turn rates that bring it to where the stick asks for,
 * and how firmly, 0 to 1. Null when the ship turns freely.
 */
function steady(
  s: Ship,
  input: ShipInput,
  dt: number,
): { pitch: number; yaw: number; hold: number } | null {
  const { keelBite, leadMost, leadSettle, leadReturn, leadSwing, leadSlow, leadFast } = s.tuning;
  const [x, y, z] = [s.vx - s.gas[0], s.vy - s.gas[1], s.vz - s.gas[2]];
  const speed = Math.sqrt(x * x + y * y + z * z);
  const { travel: was } = s;
  const fast = clamp((speed - leadSlow) / (leadFast - leadSlow), 0, 1);
  const isHeld = hypot(input.pitch, input.yaw) >= TUNING.minHeld;
  s.leadWait = Math.max(0, s.leadWait - dt);
  const isFree = isFinIn(s, input) || (s.leadWait > 0 && !isHeld);
  const hold = isFree ? 0 : fast * s.finOpen;
  if (hold === 0 || keelBite <= 0 || leadMost <= 0) {
    was.fill(0);
    return null;
  }
  const way: Dir = [x / speed, y / speed, z / speed];
  const seen = (axis: Dir): number => way[0] * axis[0] + way[1] * axis[1] + way[2] * axis[2];
  // How far the nose leads the way, along the roof and along the right wing.
  const [above, beside] = [seen(s.up), seen(s.right)];
  const aside = hypot(above, beside);
  const angle = atan2(aside, seen(s.nose));
  // Straight tail first there is no nearest way round, so it goes over the roof.
  const [leadUp, leadRight] =
    aside > TUNING.astern
      ? [(-angle * above) / aside, (-angle * beside) / aside]
      : [angle > 1 ? -angle : 0, 0];
  const [pitch, yaw] = [clamp(input.pitch, -1, 1), clamp(input.yaw, -1, 1)];
  const full = (leadMost * PI) / 180 / Math.max(1, hypot(pitch, yaw));
  const off = [pitch * full - leadUp, yaw * full - leadRight] as const;
  const isBack = !isHeld && angle < (leadMost * PI) / 180;
  const quick = isBack ? leadReturn : leadSettle;
  const swing = (quick / 2) * hypot(off[0], off[1]);
  const gain = (quick / 2) * Math.min(1, leadSwing / (swing || 1));
  // The way itself bends, and the nose goes with it.
  const isNew = was[0] === 0 && was[1] === 0 && was[2] === 0;
  const bend = (axis: Dir): number =>
    isNew
      ? 0
      : ((way[0] - was[0]) * axis[0] + (way[1] - was[1]) * axis[1] + (way[2] - was[2]) * axis[2]) /
        dt;
  const [bendUp, bendRight] = [bend(s.up), bend(s.right)];
  const bent = Math.min(1, leadSwing / (hypot(bendUp, bendRight) || 1));
  for (let i = 0; i < 3; i++) was[i] = way[i]!;
  const share = 1 - exp(-2 * quick * dt);
  return {
    pitch: lerp(s.pitchRate, bendUp * bent + off[0] * gain, share),
    yaw: lerp(s.yawRate, bendRight * bent + off[1] * gain, share),
    hold,
  };
}

/** `still` is the share of the damping that a stick held right over leaves. */
function turnRate(
  t: ShipTuning,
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
export function square({ nose, up, right }: Ship): void {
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
function aim({ push, nose }: Ship, { engine, thrust, dirX, dirY, dirZ = 0 }: ShipInput): void {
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
function boost(s: Ship, input: ShipInput, tell: Tell<ShipEvent>): void {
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
  tell({ type: 'boost', x, y, z });
}

/** Banks the ship toward what is held, and rights it from any tumble it was in. Only for show. */
function bank(s: Ship, { dirX, dirY }: ShipInput, dt: number): void {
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
function thrust(s: Ship, { brake: isBraking }: ShipInput, dt: number, tell: Tell<ShipEvent>): void {
  const { fuelBurn } = s.tuning;
  const { push } = s;
  if (s.fuel > TUNING.refilled) s.isDry = false;
  if (s.isDry) s.emptySeconds += dt;
  if (isBraking) push.fill(0);
  const effort = Math.sqrt(push[0] * push[0] + push[1] * push[1] + push[2] * push[2]);
  s.thrusting = effort > 0;
  if (!s.thrusting) return;
  // What the fuel does not cover comes from the reserve.
  const fed = burn(s, fuelBurn * effort * dt, tell);
  const reserve = (1 - fed) * s.tuning.reserveThrust;
  const kick = s.tuning.thrust * dt;
  accelerate(s, push[0] * kick * fed, push[1] * kick * fed, push[2] * kick * fed);
  if (reserve > 0) {
    // It brings a ship home, but nobody gets fast on it.
    const { entrySpeed } = s.tuning;
    const slow = kick * reserve;
    accelerate(s, push[0] * slow, push[1] * slow, push[2] * slow, entrySpeed);
  }
  for (let i = 0; i < 3; i++) push[i] = push[i]! * (fed + reserve);
}

/** The jets at the nose push back along it, whichever way the ship moves. */
function reverse(s: Ship, input: ShipInput, dt: number, tell: Tell<ShipEvent>): void {
  const squeezed = input.brake ? 0 : clamp(Number(input.reverse ?? 0), 0, 1);
  s.reverse = 0;
  const { reverse: force, reverseFuel, reserveThrust, thrust: engine, entrySpeed } = s.tuning;
  if (squeezed === 0 || force <= 0) return;
  const [x, y, z] = input.engine === 'rocket' ? s.nose : AHEAD;
  const fed = burn(s, reverseFuel * squeezed * dt, tell);
  const kick = -force * squeezed * fed * dt;
  accelerate(s, x * kick, y * kick, z * kick);
  const reserve = Math.min(force, reserveThrust * engine) * squeezed * (1 - fed);
  if (reserve > 0) {
    const slow = -reserve * dt;
    accelerate(s, x * slow, y * slow, z * slow, entrySpeed);
  }
  s.reverse = squeezed * fed + reserve / force;
}

/** Burns so much fuel, or what is left of it, and returns the share that there was. */
function burn(s: Ship, wanted: number, tell: Tell<ShipEvent>): number {
  if (s.fuel <= 0) return 0;
  if (wanted <= 0) return 1;
  const burned = Math.min(s.fuel, wanted);
  s.fuel -= burned;
  s.fuelBurned += burned;
  if (s.fuel === 0 && !s.isDry) {
    s.isDry = true;
    tell({ type: 'empty' });
  }
  return burned / wanted;
}

/** The brake pushes against the velocity until the ship is at rest, wherever the nose points. */
function brake(s: Ship, input: ShipInput, dt: number, tell: Tell<ShipEvent>): void {
  const speed = speedOf(s);
  s.braking = input.brake === true && speed > 0 && s.fuel > 0;
  if (!s.braking) return;
  const most = s.tuning.brake * dt;
  const needed = Math.min(1, speed / most);
  const lost = (most * needed * burn(s, s.tuning.brakeFuel * needed * dt, tell)) / speed;
  s.vx -= s.vx * lost;
  s.vy -= s.vy * lost;
  s.vz -= s.vz * lost;
}

/** The part of the velocity that is not along the nose. */
function slideOf({ vx, vy, vz, nose }: Pick<Ship, 'vx' | 'vy' | 'vz' | 'nose'>): Dir {
  const along = vx * nose[0] + vy * nose[1] + vz * nose[2];
  return [vx - along * nose[0], vy - along * nose[1], vz - along * nose[2]];
}

/** Slip assist: thrust against the slide, paid for in proportion, so that the ship goes where it points. */
function gripSlide(s: Ship, dt: number, tell: Tell<ShipEvent>): void {
  const { slipForce, thrust: force, fuelBurn } = s.tuning;
  const [x, y, z] = slideOf(s);
  const slide = Math.sqrt(x * x + y * y + z * z);
  if (slide === 0) return;
  const push = Math.min(slide, slipForce * dt);
  const lost = (push * burn(s, (fuelBurn * push) / force, tell)) / slide;
  s.vx -= x * lost;
  s.vy -= y * lost;
  s.vz -= z * lost;
}

/** The charge comes back with the distance flown, so a faster ship has it sooner. */
function refill(s: Ship, flown: number, tell: Tell<ShipEvent>): void {
  const { dodgeDistance } = s.tuning;
  if (dodgeDistance <= 0 || s.dodgeReady >= 1) return;
  s.dodgeReady = Math.min(1, s.dodgeReady + flown / dodgeDistance);
  if (s.dodgeReady < 1) return;
  s.distanceResets += 1;
  tell({ type: 'dodgeReady' });
}

/** One press spends the charge: on a dodge with a direction held, on a stall without one. */
function dodge(s: Ship, input: ShipInput, tell: Tell<ShipEvent>): void {
  const { dodgeSafeSeconds, moveSeconds, entrySpeed, topSpeed } = s.tuning;
  const isPressed = input.dodge && !s.dodgeWasDown;
  s.dodgeWasDown = input.dodge;
  if (!isPressed) return;
  if (s.dodgeReady < 1) {
    tell({ type: 'dodgeEmpty' });
    return;
  }
  s.dodgeReady = 0;
  // The field is wanted elsewhere.
  endSling(s, 'dodge', tell);
  const way = dodgeWay(s, input);
  if (way === null) {
    s.stall = moveSeconds;
    s.stalls += 1;
    tell({ type: 'stall', x: s.x, y: s.y, z: s.z });
    return;
  }
  const [x, y, z] = way;
  const { change, removed } = dodged(s, way, s.tuning);
  // On an empty tank it can turn the ship, but like the reserve it makes nobody fast.
  const limit = s.isDry ? entrySpeed : topSpeed;
  accelerate(s, change[0], change[1], change[2], limit);
  // A dodge breaks off a stall, which would swallow it.
  s.stall = 0;
  s.dodgeSafe = dodgeSafeSeconds;
  s.keelWait = s.tuning.keelDodge;
  s.leadWait = s.tuning.keelDodge + s.tuning.leadDodge;
  s.dodges += 1;
  s.driftRemoved += removed;
  tell({ type: 'dodge', x, y, z, removed });
}

/**
 * The unit direction of a dodge, or null for a stall. Roll counts as steering, as in Rocket League, so roll
 * held against the stick is a stall in either frame.
 */
function dodgeWay(s: Ship, input: ShipInput): Dir | null {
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

/** How a dodge along the unit vector `way` changes the velocity: first it cuts the speed against it, then it adds its kick. */
export function dodged(
  { vx, vy, vz, gas }: Pick<Ship, 'vx' | 'vy' | 'vz' | 'gas'>,
  way: Readonly<Dir>,
  { dodgeKick, dodgeKickGrowth, dodgeCut, topSpeed }: ShipTuning,
): { removed: number; change: Dir } {
  // Like the stall, it works against the gas that the ship is in.
  const [x, y, z] = [vx - gas[0], vy - gas[1], vz - gas[2]];
  const along = x * way[0] + y * way[1] + z * way[2];
  const removed = Math.min(dodgeCut, Math.max(0, -along));
  const through = Math.sqrt(x * x + y * y + z * z);
  const kick = dodgeKick * (1 + (dodgeKickGrowth * through) / topSpeed);
  // The jets may speed the ship up. What the gas adds to them only turns it, as a wing does, so the sideways part is
  // whole and the excess comes off the rest.
  const across: Dir = [x - along * way[0], y - along * way[1], z - along * way[2]];
  const rest = hypot(hypot(across[0], across[1]), across[2]);
  const most = hypot(along + removed + dodgeKick, rest);
  const pushed = along + removed + kick;
  if (hypot(pushed, rest) <= most) {
    const by = kick + removed;
    return { removed, change: [way[0] * by, way[1] * by, way[2] * by] };
  }
  const by = Math.min(most, pushed) - along;
  const lost = rest > 0 ? 1 - Math.sqrt(Math.max(0, most * most - pushed * pushed)) / rest : 0;
  const part = (i: 0 | 1 | 2): number => way[i] * by - across[i] * lost;
  return { removed, change: [part(0), part(1), part(2)] };
}

/**
 * A stall waits for its delay. Then the ship drags on the gas round it and sinks to the velocity it keeps, which is
 * that of the gas unless it was faster through it than the cut. Every push meanwhile is swallowed.
 */
function hang(s: Ship, dt: number): void {
  if (s.stall <= 0) return;
  const { moveSeconds, stallDelay, stallCut, stallFade, stallKeepsNose } = s.tuning;
  const begins = Math.max(0, moveSeconds - stallDelay);
  const before = Math.min(s.stall, begins);
  // The step may straddle the start or the end of the hang: only the seconds inside it count.
  const faded = before - Math.min(before, Math.max(0, s.stall - dt));
  const { hangV } = s;
  if (s.stall >= begins && faded > 0) {
    const [gx, gy, gz] = s.gas;
    const through = { vx: s.vx - gx, vy: s.vy - gy, vz: s.vz - gz, nose: s.nose };
    const [x, y, z]: Dir = stallKeepsNose ? slideOf(through) : [through.vx, through.vy, through.vz];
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

/**
 * The keel: the gas takes away what the ship has of speed across its nose, and leaves the rest alone. The field is
 * folded while it is the anchor of a stall or of the sling, or lies on a surface, and in the gravity drive, which has no nose to follow.
 */
function bite(s: Ship, input: ShipInput, dt: number, tell: Tell<ShipEvent>): void {
  const { drift = false } = input;
  const { keelBite, keelGrip, keelOpens, scrubCharge } = s.tuning;
  s.keel.fill(0);
  s.drifting = drift;
  if (drift) s.driftSeconds += dt;
  const isIn = isFinIn(s, input);
  s.keelWait = Math.max(0, s.keelWait - dt);
  s.finOpen = isIn ? 0 : Math.min(1, s.finOpen + dt / keelOpens);
  s.keelOpen = isIn || s.sling !== null ? 0 : Math.min(1, s.keelOpen + dt / keelOpens);
  if (s.keelOpen === 0 || keelBite <= 0) return;
  const [gx, gy, gz] = s.gas;
  const through = { vx: s.vx - gx, vy: s.vy - gy, vz: s.vz - gz, nose: s.nose };
  const [x, y, z] = slideOf(through);
  const slip = Math.sqrt(x * x + y * y + z * z);
  if (slip === 0) return;
  const force = Math.min(keelGrip * slip, keelBite) * s.keelOpen;
  const taken = Math.min(1, (force * dt) / slip);
  s.vx -= x * taken;
  s.vy -= y * taken;
  s.vz -= z * taken;
  s.keel[0] = (-x * taken) / dt;
  s.keel[1] = (-y * taken) / dt;
  s.keel[2] = (-z * taken) / dt;
  // Speed through the gas, before and after.
  const { vx, vy, vz } = through;
  const before = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const lost = before - Math.sqrt(before * before - slip * slip * taken * (2 - taken));
  s.scrubbed += lost;
  refill(s, scrubCharge * lost, tell);
}

/** The field lies elsewhere, or the pilot holds it in. The sling needs the keel too, but not the fin. */
function isFinIn(s: Ship, { drift = false, engine }: ShipInput): boolean {
  const isHeld = s.landing === 'glide' || s.landing === 'bounce' || s.stall > 0;
  return drift || isHeld || s.keelWait > 0 || engine === 'drive';
}

/** Stops the drift of a coasting ship across its nose. */
function stabilise(s: Ship, dt: number): void {
  const [x, y, z] = slideOf(s);
  const speed = Math.sqrt(x * x + y * y + z * z);
  if (speed === 0) return;
  const lost = Math.min(1, (s.tuning.stabiliser * TUNING.stabiliserForce * dt) / speed);
  s.vx -= x * lost;
  s.vy -= y * lost;
  s.vz -= z * lost;
}

export function speedOf({ vx, vy, vz }: Ship): number {
  return Math.sqrt(vx * vx + vy * vy + vz * vz);
}

/** Adds to the velocity. From the speed `limit` on that can only turn it, not lengthen it. */
function accelerate(s: Ship, dx: number, dy: number, dz: number, limit = s.tuning.topSpeed): void {
  const most = Math.max(limit, speedOf(s));
  s.vx += dx;
  s.vy += dy;
  s.vz += dz;
  const speed = speedOf(s);
  if (speed <= most) return;
  s.vx *= most / speed;
  s.vy *= most / speed;
  s.vz *= most / speed;
}

export function holdCeiling(s: Ship): void {
  const speed = speedOf(s);
  const { ceiling } = s.tuning;
  if (speed <= ceiling) return;
  s.vx *= ceiling / speed;
  s.vy *= ceiling / speed;
  s.vz *= ceiling / speed;
}
