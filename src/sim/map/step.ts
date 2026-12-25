import { clamp, cos, hypot, lerp, PI, sin, TAU } from '@/core/dmath';
import {
  addCharges,
  addFuel,
  createShip,
  type Dir,
  endSling,
  type Ground,
  moveShip,
  type Point,
  pressField,
  pushShip,
  type ShipEvent,
  type ShipInput,
  STEP_SECONDS,
  setAnchorGas,
  setGas,
  shoveShip,
  steerShip,
  type Tell,
  throwShip,
} from '../flight/index';
import { isSolid, layerAt, slowedBy, solidUpTo, spotIn, thicknessOf } from './bowl';
import { gripGroove, needGas, roundBowl } from './catch';
import { gripStar, letGo, roundStar } from './hold';
import { clearLine } from './line';
import { addMoves, placeAt } from './orbit';
import { type FirstTouch, firstTouch, withScar } from './scars';
import { spotOn } from './surfaces';
import type {
  Lamp,
  Light,
  MapEvent,
  MapTuning,
  Mist,
  Rock,
  Surface,
  Target,
  Visitor,
  Whirlpool,
  WorldMap,
} from './types';
import { addPull, dragToward, gasAt } from './world';

export const MAP_TUNING: Readonly<MapTuning> = {
  wispFuel: 6,
  hitShove: 50,
  invulnSeconds: 1,
  breakRadius: 30,
  breakFuel: 8,
  skimMargin: 15,
  skimCone: 45,
  skimSpeed: 60,
  wispReach: 14,
  orbReach: 20,
  softWall: 550,
  endWall: 300,
};

const TUNING = {
  /** Pull back inside the soft wall, cu/s²: at the wall, and from `wallDepth` cu beyond it. */
  wallPull: [150, 300],
  wallDepth: 200,
  /** It lets go of a ship that comes back in at this speed, cu/s, so that nobody is thrown across the leg. */
  wallReturn: 60,
  /** A hit folds the collector for so many seconds. Else falling onto a star would be the quickest way to charge. */
  foldSeconds: 3,
  /**
   * The middle of a whirlpool puts a ship so far clear of itself, cu, and sends it off this fast at least, cu/s. Less deep
   * than this behind the rim it does so into the bowl.
   */
  floor: { clear: 1, shove: 120, rimDeep: 30 },
};

/** What a ship is on a map before it has touched anything. */
export function createVisitor(leg: WorldMap, tuning: Visitor['tuning']): Visitor {
  return {
    ...createShip(tuning),
    leg,
    tuning,
    t: 0,
    bellyNear: false,
    mist: 0,
    charge: 0,
    light: 0,
    folded: 0,
    invuln: 0,
    wispTaken: new Uint8Array(leg.wisps.length),
    orbTaken: new Uint8Array(leg.orbs.length),
    gateTaken: new Uint8Array(leg.gates.length),
    rockHit: new Uint8Array(leg.rocks.length),
    glided: new Uint8Array(leg.surfaces?.length ?? 0),
    skimmed: new Uint8Array(leg.rocks.length),
    hold: null,
    holdWasDown: false,
    holdSpent: false,
    holdWaits: false,
    scars: [],
    wisps: 0,
    orbs: 0,
  };
}

/**
 * One step of a ship on its map: the pilot, the pushes of the world, the way, and what the ship meets on it.
 * Returns where the step began. The targets are left to `crossTargets`, so that a mode can act before them.
 */
export function flyMap(
  s: Visitor,
  input: ShipInput,
  tell: Tell<ShipEvent | MapEvent>,
  dt = STEP_SECONDS,
): Dir {
  s.invuln = Math.max(0, s.invuln - dt);
  const { whirlpool } = s.leg;
  const hands = whirlpool
    ? needGas(s, gripGroove(s, whirlpool, input, tell), tell)
    : gripStar(s, input, tell);
  steerShip(s, clearLine(s, hands, tell), tell, dt);
  pullIn(s, dt);
  drift(s, dt, tell);
  if (whirlpool) roundBowl(s, whirlpool, input, tell, dt);
  else roundStar(s, input, tell, dt);
  const from: Dir = [s.x, s.y, s.z];
  moveShip(s, tell, dt);
  s.t = s.seconds;
  touchRocks(s, from, s.t - dt, tell);
  touchSurfaces(s, from, tell);
  s.bellyNear = isBellyNear(s);
  gather(s, dt);
  collect(s, tell);
  return from;
}

/** Takes every target that the last step, which began at `from`, went through, and a star that has charged the ship. */
export function crossTargets(s: Visitor, from: Readonly<Dir>, tell: Tell<MapEvent>): void {
  s.leg.gates.forEach((gate, index) => {
    if (s.gateTaken[index] === 1) return;
    if (!(gate.light ? s.charge >= 1 : isThrough(s, from, gate))) return;
    s.gateTaken[index] = 1;
    tell({ type: 'target', index, x: gate.x, y: gate.y, z: gate.z });
  });
}

/** Charges the ship with the light that falls on it. */
function gather(s: Visitor, dt: number): void {
  const { gates, lamps, rocks } = s.leg;
  const star = gates.find((g) => g.light);
  if (!star && !lamps) return;
  s.folded = Math.max(0, s.folded - dt);
  if (s.folded > 0) s.light = 0;
  else if (lamps) s.light = lamps.reduce((sum, lamp) => sum + lampAt(lamp, s, rocks, s.t), 0);
  else s.light = lightAt(star!, s, rocks, s.t);
  s.charge += s.light * dt;
}

/** The light of a star at a place, as a share of a full charge a second. None behind a rock. */
export function lightAt(star: Target, at: Readonly<Point>, rocks: readonly Rock[], t = 0): number {
  return star.light ? shineFrom([star.x, star.y, star.z], star.light, at, rocks, t) : 0;
}

/** The same of a star that may move, and whose own body is a rock that shades nothing of it. */
export function lampAt(lamp: Lamp, at: Readonly<Point>, rocks: readonly Rock[], t: number): number {
  return shineFrom(placeAt(lamp, t, [0, 0, 0]), lamp.light, at, rocks, t, lamp.rock);
}

function shineFrom(
  from: Dir,
  light: Light,
  at: Readonly<Point>,
  rocks: readonly Rock[],
  t: number,
  own = -1,
): number {
  const way: Dir = [from[0] - at.x, from[1] - at.y, from[2] - at.z];
  const far = way[0] * way[0] + way[1] * way[1] + way[2] * way[2];
  if (far === 0) return 0;
  const rock: Dir = [0, 0, 0];
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i]!;
    if (i === own || (own >= 0 && r.of === own)) continue;
    rockAt(r, t, rock);
    const [x, y, z] = [rock[0] - at.x, rock[1] - at.y, rock[2] - at.z];
    // How far along the way to the star the rock is. The star itself is a rock too, at the end of it.
    const along = (x * way[0] + y * way[1] + z * way[2]) / far;
    if (along <= 0 || along >= 1) continue;
    const off = x * x + y * y + z * z - along * along * far;
    if (off < r.radius * r.radius) return 0;
  }
  return (light.rate * light.at * light.at) / far;
}

/** Past the soft wall, or beyond either end, a current carries the ship back in, harmlessly. */
function pullIn(s: Visitor, dt: number): void {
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

/** Gas and heavy things push the ship whatever it does, also while it hangs. */
function drift(s: Visitor, dt: number, tell: Tell<ShipEvent | MapEvent>): void {
  const { mist, pulls, surfaces, whirlpool } = s.leg;
  if (whirlpool) wade(s, whirlpool, dt, tell);
  if (mist) soak(s, mist, dt, tell);
  if (mist && s.sling) setAnchorGas(s, flowOf(gasAt(mist, s.sling)));
  if (pulls) {
    pushShip(s, (v) => {
      const force: Dir = [0, 0, 0];
      for (const pull of pulls) addPull(pull, s, force, s.t, v);
      for (let i = 0; i < 3; i++) v[i] = v[i]! + force[i]! * dt;
    });
  }
  if (surfaces) pressField(s, groundUnder(s, surfaces), tell, dt);
}

/**
 * The gas of a whirlpool slows a ship by its density and the square of the speed through it. Its thick middle is as good
 * as a body: it throws a ship back out that comes into it too fast.
 */
function wade(s: Visitor, w: Whirlpool, dt: number, tell: Tell<ShipEvent | MapEvent>): void {
  const wasIn = s.mist > 0;
  const layer = layerAt(w, s);
  s.mist = layer?.thick ?? 0;
  if (wasIn !== s.mist > 0) tell({ type: wasIn ? 'mistOut' : 'mistIn', x: s.x, y: s.y, z: s.z });
  setGas(s, layer?.flow ?? [0, 0, 0]);
  if (s.sling) setAnchorGas(s, layerAt(w, s.sling)?.flow ?? [0, 0, 0]);
  if (!layer) return;
  const { flow, density, fuel } = layer;
  const speed = speedIn(s, flow);
  if (isSolid(density, speed)) {
    bounceOff(s, w, speed, tell);
    return;
  }
  // As a share of the speed that is left, so that a long step in thick gas cannot turn the ship round.
  const lost = speed > 0 ? (slowedBy(density, speed) * dt) / speed : 0;
  const share = lost / (1 + lost);
  pushShip(s, (v) => {
    for (let i = 0; i < 3; i++) v[i] = v[i]! - (v[i]! - flow[i]!) * share;
  });
  addFuel(s, fuel * dt);
}

const speedIn = ({ vx, vy, vz }: Visitor, [x, y, z]: Readonly<Dir>): number =>
  Math.sqrt((vx - x) * (vx - x) + (vy - y) * (vy - y) + (vz - z) * (vz - z));

/** Out over the top of the whirlpool, or at its rim back into the bowl. */
function bounceOff(
  s: Visitor,
  w: Whirlpool,
  speed: number,
  tell: Tell<ShipEvent | MapEvent>,
): void {
  const { high, wide, out } = spotIn(w, s);
  const { normal } = w;
  const { rimDeep, clear, shove } = TUNING.floor;
  const side = high < 0 ? -1 : 1;
  const top = solidUpTo(w, speed) * thicknessOf(w, wide);
  const isRim = wide - w.rim < Math.min(rimDeep, top - Math.abs(high));
  const [lift, move] = isRim ? [0, w.rim - clear - wide] : [side * (top + clear) - high, 0];
  const way: Dir = [0, 0, 0];
  for (let i = 0; i < 3; i++) way[i] = isRim ? -out[i]! : side * normal[i]!;
  const place = {
    x: s.x + normal[0] * lift + out[0] * move,
    y: s.y + normal[1] * lift + out[1] * move,
    z: s.z + normal[2] * lift + out[2] * move,
  };
  throwShip(s, place, way, shove);
  if (!strike(s, tell)) return;
  tell({ type: 'crash', isGas: true, speed, x: s.x, y: s.y, z: s.z });
}

/** The mist pulls the ship toward its own velocity, and feeds it. */
function soak(s: Visitor, mist: readonly Mist[], dt: number, tell: Tell<MapEvent>): void {
  const wasIn = s.mist > 0;
  const gas = gasAt(mist, s);
  s.mist = gas?.thick ?? 0;
  if (wasIn !== s.mist > 0) {
    tell({ type: wasIn ? 'mistOut' : 'mistIn', x: s.x, y: s.y, z: s.z });
  }
  if (!gas) {
    setGas(s, flowOf(null));
    return;
  }
  setGas(s, flowOf(gas));
  pushShip(s, (v) => dragToward(v, gas, dt));
  addFuel(s, gas.fuel * gas.thick * dt);
}

/** Where the mist thins out there is ever more of the gas of the stream, which rests. */
function flowOf(gas: ReturnType<typeof gasAt>): Dir {
  if (!gas) return [0, 0, 0];
  const { flow, thick } = gas;
  return [flow[0] * thick, flow[1] * thick, flow[2] * thick];
}

/** Where a rock is at a time. `out` is filled and returned. */
export function rockAt(rock: Rock, t: number, out: Dir): Dir {
  const { x, y, z, vx, vy, vz, swing } = rock;
  out[0] = x + vx * t;
  out[1] = y + vy * t;
  out[2] = z + vz * t;
  addMoves(rock, t, out);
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
function touchRocks(
  s: Visitor,
  [px, py, pz]: Dir,
  before: number,
  tell: Tell<ShipEvent | MapEvent>,
): void {
  const { rocks } = s.leg;
  const { skimMargin, skimSpeed } = s.tuning;
  const slowest = skimSpeed * (s.t - before);
  for (let i = 0; i < rocks.length; i++) {
    if (s.rockHit[i] === 1) continue;
    const rock = rocks[i]!;
    const whole = rock.of ?? i;
    const reach = rock.radius + s.tuning.radius;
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
    if (gap <= s.tuning.dodgeShell && isBreaking(s, rock)) burst(s, i, tell);
    else if (gap <= 0) {
      const met = firstTouch([ax, ay, az], [dx, dy, dz], reach);
      touch(s, i, [x, y, z], { ...met, speed: met.speed / (s.t - before) }, tell);
    } else if (
      gap <= skimMargin &&
      along <= 1 &&
      s.skimmed[whole] === 0 &&
      moved >= slowest * slowest
    ) {
      // It is past its closest point.
      s.skimmed[whole] = 1;
      if (s.invuln > 0) continue;
      const isBelly = isBellyTo(s, x, y, z);
      tell({ type: 'pass', index: whole, isBelly, x: s.x, y: s.y, z: s.z });
    }
  }
}

/** The underside of the ship faces a rock that it sees the ship at (x, y, z) from. */
function isBellyTo({ up, tuning }: Visitor, x: number, y: number, z: number): boolean {
  const above = x * up[0] + y * up[1] + z * up[2];
  return above >= cos((tuning.skimCone * PI) / 180) * Math.sqrt(x * x + y * y + z * z);
}

function isBellyNear(s: Visitor): boolean {
  const { rocks } = s.leg;
  for (let i = 0; i < rocks.length; i++) {
    const rock = rocks[i]!;
    const reach = rock.radius + s.tuning.radius + 2 * s.tuning.skimMargin;
    if (s.rockHit[i] === 1 || s.skimmed[rock.of ?? i] === 1) continue;
    rockAt(rock, s.t, is);
    const z = s.z - is[2];
    if (z > reach || z < -reach) continue;
    const x = s.x - is[0];
    const y = s.y - is[1];
    if (x * x + y * y + z * z <= reach * reach && isBellyTo(s, x, y, z)) return true;
  }
  return false;
}

/** A small rock bursts on the field that a dodge has wrapped round the hull. */
function isBreaking({ dodgeSafe, tuning }: Visitor, { shove, radius }: Rock): boolean {
  return dodgeSafe > 0 && shove === undefined && radius <= tuning.breakRadius;
}

function burst(s: Visitor, index: number, tell: Tell<MapEvent>): void {
  s.rockHit[index] = 1;
  addFuel(s, s.tuning.breakFuel);
  tell({ type: 'break', index, x: s.x, y: s.y, z: s.z });
}

/**
 * A rock shoves the ship off and gives way. A star throws it clear. (x, y, z) is the ship, seen from the rock, and
 * `met` is how they first touched.
 */
function touch(
  s: Visitor,
  index: number,
  [x, y, z]: Readonly<Dir>,
  { out, speed }: FirstTouch,
  tell: Tell<ShipEvent | MapEvent>,
): void {
  const rock = s.leg.rocks[index]!;
  const off = Math.sqrt(x * x + y * y + z * z);
  // From its very middle any way is out.
  const way: Dir = off > 0 ? [x / off, y / off, z / off] : [0, 1, 0];
  if (rock.shove !== undefined) {
    const [rx, ry, rz] = rockAt(rock, s.t, [0, 0, 0]);
    const reach = rock.radius + s.tuning.radius;
    const surface = { x: rx + way[0] * reach, y: ry + way[1] * reach, z: rz + way[2] * reach };
    throwShip(s, surface, way, rock.shove);
  }
  if (!strike(s, tell)) return;
  if (rock.shove === undefined) {
    s.rockHit[index] = 1;
    const { hitShove } = s.tuning;
    shoveShip(s, [way[0] * hitShove, way[1] * hitShove, way[2] * hitShove]);
  }
  const r = rock.radius;
  const at = { x: out[0] * r, y: out[1] * r, z: out[2] * r };
  s.scars = withScar(s.scars, { rock: index, ...at, out, t: s.t, speed });
  tell({ type: 'crash', index: rock.of ?? index, speed, x: s.x, y: s.y, z: s.z });
}

/** False while the ship is safe from harm. Afterwards it is so for a while. */
function strike(s: Visitor, tell: Tell<ShipEvent | MapEvent>): boolean {
  if (s.invuln > 0) return false;
  s.invuln = s.tuning.invulnSeconds;
  s.folded = TUNING.foldSeconds;
  endSling(s, 'hit', tell);
  letGo(s, 'hit', tell);
  return true;
}

/** The nearest surface that the ship is over, on either side of it. */
export function groundUnder(s: Readonly<Visitor>, surfaces: readonly Surface[]): Ground | null {
  let ground: Ground | null = null;
  for (let i = 0; i < surfaces.length; i++) {
    const { height, normal: n, isOver } = spotOn(surfaces[i]!, s);
    const far = Math.abs(height);
    if (!isOver || far >= s.tuning.fieldReach || (ground && far >= ground.height)) continue;
    const side = height < 0 ? -1 : 1;
    ground = { surface: i, height: far, normal: [n[0] * side, n[1] * side, n[2] * side] };
  }
  return ground;
}

/** A surface stops a ship from either side, swept over the step, and does not give way. */
function touchSurfaces(s: Visitor, [x, y, z]: Dir, tell: Tell<ShipEvent | MapEvent>): void {
  const { radius, hitShove } = s.tuning;
  s.leg.surfaces?.forEach((hull, surface) => {
    const before = spotOn(hull, { x, y, z });
    const now = spotOn(hull, s);
    const side = before.height < 0 ? -1 : 1;
    const [high, low] = [before.height * side, now.height * side];
    if (low >= radius || low >= high) return;
    // Where on the step it reached the hull. One that comes in over the edge is there already.
    const f = clamp((high - radius) / (high - low), 0, 1);
    let met = { x: lerp(x, s.x, f), y: lerp(y, s.y, f), z: lerp(z, s.z, f) };
    let spot = spotOn(hull, met);
    if (!spot.isOver) {
      if (!now.isOver || low <= -radius) return;
      spot = now;
      met = { x: s.x, y: s.y, z: s.z };
    }
    const n = spot.normal;
    const way: Dir = [n[0] * side, n[1] * side, n[2] * side];
    const out = radius - spot.height * side;
    const place = {
      x: met.x + way[0] * out,
      y: met.y + way[1] * out,
      z: met.z + way[2] * out,
    };
    const speed = Math.max(0, -(s.vx * way[0] + s.vy * way[1] + s.vz * way[2]));
    throwShip(s, place, way, hitShove);
    if (!strike(s, tell)) return;
    const at = {
      x: place.x - way[0] * radius,
      y: place.y - way[1] * radius,
      z: place.z - way[2] * radius,
    };
    s.scars = withScar(s.scars, { surface, ...at, out: way, t: s.t, speed });
    tell({ type: 'crash', surface, speed, x: s.x, y: s.y, z: s.z });
  });
}

function collect(s: Visitor, tell: Tell<MapEvent>): void {
  const { wispFuel, wispReach, orbReach } = s.tuning;
  const wisps = takeNear(s, 'wisp', s.leg.wisps, s.wispTaken, wispReach, tell);
  s.wisps += wisps;
  addFuel(s, wisps * wispFuel);
  const orbs = takeNear(s, 'orb', s.leg.orbs, s.orbTaken, orbReach, tell);
  s.orbs += orbs;
  addCharges(s, orbs);
}

/** Takes every pickup within reach and returns how many. */
function takeNear(
  s: Visitor,
  type: 'wisp' | 'orb',
  pickups: Point[],
  taken: Uint8Array,
  reach: number,
  tell: Tell<MapEvent>,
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
    tell({ type, index: i, x, y, z });
  }
  return count;
}

const ALONG: Readonly<Dir> = [0, 0, 1];

/** The last step went through the disc of a ring, from either side. */
export function isThrough(s: Readonly<Point>, from: Readonly<Dir>, ring: Target): boolean {
  return crossedAt(s, from, ring) <= ring.radius * ring.radius;
}

/** How far from its middle the last step crossed the plane of a ring, squared, cu². Infinite if it did not. */
export function crossedAt(s: Readonly<Point>, from: Readonly<Dir>, ring: Target): number {
  const [nx, ny, nz] = ring.normal ?? ALONG;
  const ax = from[0] - ring.x;
  const ay = from[1] - ring.y;
  const az = from[2] - ring.z;
  const bx = s.x - ring.x;
  const by = s.y - ring.y;
  const bz = s.z - ring.z;
  const a = ax * nx + ay * ny + az * nz;
  const b = bx * nx + by * ny + bz * nz;
  if (a < 0 === b < 0) return Number.POSITIVE_INFINITY;
  const f = a / (a - b);
  const x = lerp(ax, bx, f);
  const y = lerp(ay, by, f);
  const z = lerp(az, bz, f);
  return x * x + y * y + z * z;
}
